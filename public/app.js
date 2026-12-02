(() => {
  'use strict';

  // =========================================================
  // Banner Ads Configuration
  // Customize each slot ("top", "mid", "bottom"):
  //   type: 'promo'  -> rotating built-in banner slides
  //   type: 'image'  -> { type: 'image', imageUrl, href, alt }
  //   type: 'html'   -> { type: 'html', html: '<ins class="adsbygoogle"...></ins>' }
  // =========================================================
  const BANNER_ADS = {
    top: {
      type: 'promo',
      slides: [
        {
          badge: 'SPONSORED',
          sponsor: 'Hemant Bullion Vault',
          icon: '🪙',
          title: '24K Hallmarked Gold Coins & 999.9 Fine Silver Bars',
          desc: 'Instant live-linked pricing with transparent spreads across 1g to 1kg mint editions.',
          ctaText: 'View Live Coins',
          ctaHref: '#coins-vault',
          theme: 'gold',
        },
        {
          badge: 'PARTNER AD',
          sponsor: 'Bullion Desk Pro',
          icon: '📊',
          title: 'Instant GST & Weight Estimator for Gold & Silver Trades',
          desc: 'Calculate exact 10g, Tola, and Kilogram totals synced to real-time market ticks.',
          ctaText: 'Open Calculator',
          ctaHref: '#calculator-panel',
          theme: 'silver',
        },
      ],
    },
    mid: {
      type: 'promo',
      slides: [
        {
          badge: 'PROMOTED',
          sponsor: 'MCX & Global Spot Alerts',
          icon: '⚡',
          title: 'Track XAU/USD, XAG/USD & Domestic JDR Rates Side-by-Side',
          desc: 'Switch between Card Grid and Terminal Table views with millisecond tick flash indicators.',
          ctaText: 'Explore All Rates',
          ctaHref: '#live-rates',
          theme: 'gold',
        },
        {
          badge: 'ADVERTISE',
          sponsor: 'Prime Placement · 970×90',
          icon: '✨',
          title: 'Showcase Your Jewellery, Refinery, or Bullion Brand Here',
          desc: 'High-visibility banner placement seen by active gold & silver traders all day.',
          ctaText: 'Feature Banner',
          ctaHref: '#top',
          theme: 'silver',
        },
      ],
    },
    bottom: {
      type: 'promo',
      slides: [
        {
          badge: 'FEATURED PARTNER',
          sponsor: 'Secure Assay & Storage',
          icon: '🏛️',
          title: 'Certified 995 & 999.9 Purity Standards — Built for Bullion Buyers',
          desc: 'Compare ready stock bullion rates and minted coins in real time on Hemant Bullion Pulse.',
          ctaText: 'Back to Spot Pulse',
          ctaHref: '#spot-pulse',
          theme: 'gold',
        },
      ],
    },
  };

  // =========================================================
  // Application State
  // =========================================================
  const state = {
    products: [],
    refProduct: [],
    refDetails: [],
    coins: [],
    contact: null,
    alerts: [],
    bankDetails: [],
    updates: [],
    history: {},
    meta: {
      connectionStatus: 'connecting',
      tickCount: 0,
      lastTickAt: null,
    },
    ui: {
      productFilter: 'all', // all | featured | gold | silver
      productSearch: '',
      productView: 'cards', // cards | table
      coinFilter: 'all', // all | gold | silver
      showNextMonth: false,
      calmFx: false,
    },
    prevRates: {
      ref: {},
      prod: {},
      coin: {},
    },
    flashes: new Map(), // key -> { dir: 'up'|'down', expiresAt: number }
  };

  // =========================================================
  // Utilities
  // =========================================================
  const $ = (sel) => document.querySelector(sel);
  const toNum = (val) => {
    if (val == null || val === '--' || val === '') return null;
    const n = Number(String(val).replace(/,/g, '').trim());
    return Number.isFinite(n) ? n : null;
  };

  const escapeHtml = (str) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function formatIndianNumber(val, decimals = 0) {
    const n = toNum(val);
    if (n === null) return '--';
    return n.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  function formatSymbolPrice(symbol, val) {
    const n = toNum(val);
    if (n === null) return '--';
    if (symbol === 'XAUUSD' || symbol === 'XAGUSD') {
      return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (symbol === 'INRSpot') {
      return `₹${n.toFixed(2)}`;
    }
    return `₹${formatIndianNumber(n, 0)}`;
  }

  function formatInr(val, decimals = 0) {
    const n = toNum(val);
    if (n === null) return '--';
    return `₹${formatIndianNumber(n, decimals)}`;
  }

  function recordFlash(key, nextVal, prevVal) {
    const next = toNum(nextVal);
    const prev = toNum(prevVal);
    if (next === null || prev === null || next === prev) return;
    state.flashes.set(key, {
      dir: next > prev ? 'up' : 'down',
      expiresAt: Date.now() + 950,
    });
  }

  function getFlashClass(key) {
    const item = state.flashes.get(key);
    if (!item) return { box: '', val: '' };
    if (Date.now() > item.expiresAt) {
      state.flashes.delete(key);
      return { box: '', val: '' };
    }
    return item.dir === 'up'
      ? { box: 'flash-up', val: 'val-up' }
      : { box: 'flash-down', val: 'val-down' };
  }

  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // =========================================================
  // Animated Relatable Bullion Pulse Canvas
  // =========================================================
  const canvasFX = (() => {
    const canvas = $('#bullionCanvas');
    const ctx = canvas.getContext('2d');
    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles = [];
    let pulseEnergy = 0.25;
    let mouse = { x: -9999, y: -9999 };
    let tick = 0;

    function initParticles() {
      const count = Math.min(72, Math.max(32, Math.floor((width * height) / 24000)));
      particles = Array.from({ length: count }, (_, i) => {
        const isGold = i % 3 !== 0;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          r: 1 + Math.random() * 2.4,
          vx: (Math.random() - 0.5) * 0.35,
          vy: -0.15 - Math.random() * 0.4,
          alpha: 0.2 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
          isGold,
        };
      });
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParticles();
    }

    function triggerPulse() {
      pulseEnergy = Math.min(1.4, pulseEnergy + 0.55);
    }

    function drawPulseRibbon(yBase, amplitude, freq, speed, colorStops, lineWidth) {
      ctx.save();
      ctx.beginPath();
      const step = 10;
      for (let x = 0; x <= width; x += step) {
        const normX = x / Math.max(1, width);
        const wave1 = Math.sin(x * freq + tick * speed);
        const wave2 = Math.cos(x * freq * 0.45 - tick * speed * 0.7);
        // Subtle heartbeat spike near center-right
        const beatPos = ((tick * 0.008) % 1.4) - 0.2;
        const dist = Math.abs(normX - beatPos);
        const ecgSpike = dist < 0.06 ? Math.sin(((normX - beatPos) / 0.06) * Math.PI * 2) * (1 - dist / 0.06) * 28 * pulseEnergy : 0;
        const y = yBase + (wave1 * 0.65 + wave2 * 0.35) * amplitude + ecgSpike;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const grad = ctx.createLinearGradient(0, 0, width, 0);
      for (const [offset, color] of colorStops) {
        grad.addColorStop(offset, color);
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.restore();
    }

    function frame() {
      ctx.clearRect(0, 0, width, height);

      const speedMult = state.ui.calmFx ? 0.25 : 1;
      tick += 0.032 * speedMult;
      pulseEnergy = Math.max(0.22, pulseEnergy * 0.965);

      // Draw animated bullion pulse waves
      drawPulseRibbon(
        height * 0.28,
        18 + pulseEnergy * 10,
        0.0045,
        0.9,
        [
          [0, 'rgba(245, 197, 66, 0.0)'],
          [0.3, 'rgba(245, 197, 66, 0.14)'],
          [0.55, 'rgba(255, 242, 178, 0.26)'],
          [0.85, 'rgba(217, 155, 30, 0.1)'],
          [1, 'rgba(245, 197, 66, 0.0)'],
        ],
        1.5
      );

      drawPulseRibbon(
        height * 0.62,
        16 + pulseEnergy * 8,
        0.0038,
        -0.7,
        [
          [0, 'rgba(167, 184, 206, 0.0)'],
          [0.25, 'rgba(167, 184, 206, 0.12)'],
          [0.6, 'rgba(229, 237, 247, 0.18)'],
          [1, 'rgba(167, 184, 206, 0.0)'],
        ],
        1.2
      );

      // Draw floating metallic gold & silver particles
      for (const p of particles) {
        p.x += p.vx * speedMult;
        p.y += p.vy * speedMult;
        p.phase += 0.04 * speedMult;

        // Subtle cursor interaction
        const dx = p.x - mouse.x;
        const dy = p.y - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 130 && dist > 1) {
          p.x += (dx / dist) * 0.6;
          p.y += (dy / dist) * 0.6;
        }

        if (p.y < -12) {
          p.y = height + 12;
          p.x = Math.random() * width;
        }
        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;

        const twinkle = 0.55 + 0.45 * Math.sin(p.phase);
        const alpha = p.alpha * twinkle * (0.85 + pulseEnergy * 0.25);

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.isGold
          ? `rgba(245, 197, 66, ${alpha.toFixed(3)})`
          : `rgba(210, 224, 242, ${(alpha * 0.8).toFixed(3)})`;
        ctx.fill();
      }

      requestAnimationFrame(frame);
    }

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', (e) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    });

    resize();
    requestAnimationFrame(frame);

    return { triggerPulse };
  })();

  // =========================================================
  // Sparkline SVG Builder
  // =========================================================
  function buildSparklineSvg(points, strokeColor, fillId) {
    if (!Array.isArray(points) || points.length < 2) {
      return `
        <svg class="sparkline-svg" viewBox="0 0 180 36" preserveAspectRatio="none">
          <line x1="0" y1="18" x2="180" y2="18" stroke="rgba(255,255,255,0.12)" stroke-dasharray="4 4" stroke-width="1.2"/>
        </svg>
      `;
    }

    const vals = points.map((p) => p.v);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const w = 180;
    const h = 36;
    const pad = 4;

    const coords = vals.map((v, idx) => {
      const x = (idx / (vals.length - 1)) * w;
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return [x.toFixed(1), y.toFixed(1)];
    });

    const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c[0]},${c[1]}`).join(' ');
    const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
    const last = coords[coords.length - 1];

    return `
      <svg class="sparkline-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="${fillId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.32" />
            <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0" />
          </linearGradient>
        </defs>
        <path d="${areaPath}" fill="url(#${fillId})" />
        <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="${last[0]}" cy="${last[1]}" r="2.6" fill="${strokeColor}" />
      </svg>
    `;
  }

  // =========================================================
  // Renderers
  // =========================================================
  function renderStatus() {
    const pill = $('#streamStatusPill');
    const txt = $('#streamStatusText');
    const st = state.meta.connectionStatus || 'connecting';

    pill.className = `stream-pill ${st}`;
    if (st === 'connected') txt.textContent = 'LIVE · WSS';
    else if (st === 'reconnecting') txt.textContent = 'RECONNECTING...';
    else if (st === 'disconnected') txt.textContent = 'DISCONNECTED';
    else txt.textContent = 'CONNECTING...';

    $('#tickMeta').textContent = `Ticks: ${state.meta.tickCount || 0}`;
    if (state.meta.lastTickAt) {
      const dt = new Date(state.meta.lastTickAt);
      $('#lastSyncTime').textContent = `Last update: ${dt.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })} IST`;
    }
  }

  function renderTopTicker() {
    const parts = [];
    if (state.contact?.marqueeBottom) {
      parts.push(`<span class="ticker-item"><strong>DESK NOTICE:</strong> ${escapeHtml(state.contact.marqueeBottom)}</span>`);
    }

    const spots = ['gold', 'silver', 'XAUUSD', 'XAGUSD', 'INRSpot'];
    for (const sym of spots) {
      const item = state.refProduct.find((r) => r.symbol === sym);
      if (!item) continue;
      const meta = state.refDetails.find((d) => d.source === sym);
      const label = meta?.name || item.Name || sym;
      parts.push(
        `<span class="ticker-item"><strong>${escapeHtml(label)}</strong> Bid ${escapeHtml(
          formatSymbolPrice(sym, item.Bid)
        )} · Ask ${escapeHtml(formatSymbolPrice(sym, item.Ask))}</span>`
      );
    }

    if (parts.length === 0) {
      parts.push('<span class="ticker-item">Streaming live bullion market rates...</span>');
    }

    const combined = parts.join('') + parts.join('');
    $('#topTickerTrack').innerHTML = combined;
  }

  function renderHeroKpis() {
    const goldProd =
      state.products.find((p) => p.iv && p.src === 'gold') ||
      state.products.find((p) => p.src === 'gold');
    const silverProd =
      state.products.find((p) => p.iv && p.src === 'silver' && /PETI|999/i.test(p.name)) ||
      state.products.find((p) => p.iv && p.src === 'silver') ||
      state.products.find((p) => p.src === 'silver');

    if (goldProd) {
      $('#kpiGoldPrice').textContent = formatInr(goldProd.ask !== '--' ? goldProd.ask : goldProd.bid);
      $('#kpiGoldSub').textContent = `${goldProd.name} · High ${formatInr(goldProd.high)}`;
    }
    if (silverProd) {
      $('#kpiSilverPrice').textContent = formatInr(silverProd.ask !== '--' ? silverProd.ask : silverProd.bid);
      $('#kpiSilverSub').textContent = `${silverProd.name} · High ${formatInr(silverProd.high)}`;
    }

    const xau = toNum(state.refProduct.find((r) => r.symbol === 'XAUUSD')?.Ask);
    const xag = toNum(state.refProduct.find((r) => r.symbol === 'XAGUSD')?.Ask);
    if (xau && xag) {
      $('#kpiRatio').textContent = `${(xau / xag).toFixed(2)} : 1`;
    }

    if (state.contact?.marqueeBottom) {
      $('#noticeBannerText').textContent = state.contact.marqueeBottom;
    }
  }

  function renderAlerts() {
    const box = $('#alertsBanner');
    if (!Array.isArray(state.alerts) || state.alerts.length === 0) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    box.classList.remove('hidden');
    box.innerHTML = state.alerts
      .map((a) => `<div><strong>⚡ Market Alert:</strong> ${escapeHtml(a.title || a.message || JSON.stringify(a))}</div>`)
      .join('');
  }

  function renderSpotGrid() {
    const baseOrder = ['gold', 'silver', 'XAUUSD', 'XAGUSD', 'INRSpot'];
    const extraOrder = state.ui.showNextMonth ? ['goldnext', 'silvernext'] : [];
    const symbols = [...baseOrder, ...extraOrder];

    const cards = symbols
      .map((sym) => {
        const item = state.refProduct.find((r) => r.symbol === sym);
        if (!item) return '';
        const detail = state.refDetails.find((d) => d.source === sym);
        const title =
          detail?.name ||
          (sym === 'goldnext'
            ? 'GOLD NEXT MONTH'
            : sym === 'silvernext'
            ? 'SILVER NEXT MONTH'
            : item.Name || sym);

        const isGold = sym === 'gold' || sym === 'goldnext' || sym === 'XAUUSD';
        const isSilver = sym === 'silver' || sym === 'silvernext' || sym === 'XAGUSD';
        const cardType = isGold ? 'is-gold' : isSilver ? 'is-silver' : 'is-fx';
        const dotType = isGold ? 'gold' : isSilver ? 'silver' : 'fx';
        const sparkColor = isGold ? '#f5c542' : isSilver ? '#cbd5e1' : '#38bdf8';

        const diffNum = toNum(item.Difference);
        const diffCls = diffNum > 0 ? 'pos' : diffNum < 0 ? 'neg' : 'flat';
        const diffText =
          diffNum === null ? '--' : `${diffNum > 0 ? '+' : ''}${diffNum}`;

        const bidFlash = getFlashClass(`ref:${sym}:bid`);
        const askFlash = getFlashClass(`ref:${sym}:ask`);

        const lowNum = toNum(item.Low);
        const highNum = toNum(item.High);
        const curNum = toNum(item.Ask) ?? toNum(item.Bid);
        let pct = 50;
        if (lowNum !== null && highNum !== null && curNum !== null && highNum > lowNum) {
          pct = Math.max(0, Math.min(100, ((curNum - lowNum) / (highNum - lowNum)) * 100));
        }

        const isFuture = sym === 'gold' || sym === 'silver' || sym === 'goldnext' || sym === 'silvernext';
        const bidLabel = isFuture ? 'BUY' : 'BID';
        const askLabel = isFuture ? 'SELL' : 'ASK';

        const hist = state.history[`ref:${sym}`] || [];
        const sparkSvg = buildSparklineSvg(hist, sparkColor, `spark_${sym}`);

        return `
          <article class="spot-card ${cardType}">
            <div class="spot-top">
              <div class="spot-title-wrap">
                <span class="metal-dot ${dotType}"></span>
                <span class="spot-name">${escapeHtml(title)}</span>
              </div>
              <span class="diff-badge ${diffCls}">${escapeHtml(diffText)}</span>
            </div>

            <div class="spot-prices">
              <div class="price-box ${bidFlash.box}">
                <span class="lbl">${bidLabel}</span>
                <span class="val ${bidFlash.val}">${escapeHtml(formatSymbolPrice(sym, item.Bid))}</span>
              </div>
              <div class="price-box ${askFlash.box}">
                <span class="lbl">${askLabel}</span>
                <span class="val ${askFlash.val}">${escapeHtml(formatSymbolPrice(sym, item.Ask))}</span>
              </div>
            </div>

            <div class="sparkline-wrap">${sparkSvg}</div>

            <div class="range-bar-wrap">
              <div class="range-labels mono">
                <span>L: ${escapeHtml(formatSymbolPrice(sym, item.Low))}</span>
                <span>${escapeHtml(item.Time || '')}</span>
                <span>H: ${escapeHtml(formatSymbolPrice(sym, item.High))}</span>
              </div>
              <div class="range-track">
                <div class="range-fill" style="width:${pct.toFixed(1)}%"></div>
                <div class="range-thumb" style="left:${pct.toFixed(1)}%"></div>
              </div>
            </div>
          </article>
        `;
      })
      .filter(Boolean)
      .join('');

    $('#spotGrid').innerHTML = cards || '<div class="empty-state">Waiting for live spot &amp; futures stream...</div>';
  }

  function getFilteredProducts() {
    const q = state.ui.productSearch.trim().toLowerCase();
    return state.products.filter((p) => {
      if (state.ui.productFilter === 'featured' && !p.iv) return false;
      if (state.ui.productFilter === 'gold' && p.src !== 'gold') return false;
      if (state.ui.productFilter === 'silver' && p.src !== 'silver') return false;
      if (q) {
        const hay = `${p.name || ''} ${p.desc || ''} ${p.src || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderProducts() {
    const featured = state.products.filter((p) => p.iv);
    const featuredHtml = featured
      .map((p) => {
        const isSilver = p.src === 'silver';
        const bidFlash = getFlashClass(`prod:${p.id}:bid`);
        const askFlash = getFlashClass(`prod:${p.id}:ask`);
        const diffNum = toNum(p.diff);
        const diffCls = diffNum > 0 ? 'pos' : diffNum < 0 ? 'neg' : 'flat';

        return `
          <article class="product-card featured ${isSilver ? 'is-silver' : 'is-gold'}">
            <div class="prod-head">
              <h4 class="prod-title">${escapeHtml(p.name)}</h4>
              <div class="prod-badges">
                <span class="metal-pill ${isSilver ? 'silver' : 'gold'}">${isSilver ? 'SILVER' : 'GOLD'}</span>
                <span class="diff-badge ${diffCls}">${diffNum !== null ? `${diffNum > 0 ? '+' : ''}${diffNum}` : '--'}</span>
              </div>
            </div>
            <p class="prod-desc">${escapeHtml((p.desc || '').trim())}</p>
            <div class="prod-rates">
              <div class="price-box ${bidFlash.box}">
                <span class="lbl">BUY</span>
                <span class="val ${bidFlash.val}">${p.bid && p.bid !== '--' ? escapeHtml(formatInr(p.bid)) : '--'}</span>
              </div>
              <div class="price-box ${askFlash.box}">
                <span class="lbl">SELL</span>
                <span class="val ${askFlash.val}">${p.ask && p.ask !== '--' ? escapeHtml(formatInr(p.ask)) : '--'}</span>
              </div>
            </div>
            <div class="prod-foot">
              <span class="mono">L: ${escapeHtml(formatInr(p.low))} · H: ${escapeHtml(formatInr(p.high))}</span>
              <button type="button" class="calc-mini-btn" data-calc-id="${p.id}">Calculate</button>
            </div>
          </article>
        `;
      })
      .join('');

    $('#featuredBannerGrid').innerHTML = featuredHtml;

    const list = getFilteredProducts();
    const container = $('#productsContainer');

    if (list.length === 0) {
      container.className = 'products-grid';
      container.innerHTML = '<div class="empty-state">No bullion products match your filter.</div>';
      return;
    }

    if (state.ui.productView === 'table') {
      container.className = '';
      const rows = list
        .map((p) => {
          const isSilver = p.src === 'silver';
          const bidFlash = getFlashClass(`prod:${p.id}:bid`);
          const askFlash = getFlashClass(`prod:${p.id}:ask`);
          const diffNum = toNum(p.diff);
          const diffCls = diffNum > 0 ? 'pos' : diffNum < 0 ? 'neg' : 'flat';

          return `
            <tr>
              <td>
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px;">
                  <span class="metal-pill ${isSilver ? 'silver' : 'gold'}">${isSilver ? 'AG' : 'AU'}</span>
                  <strong>${escapeHtml(p.name)}</strong>
                </div>
                <div style="font-size:0.72rem;color:var(--text-secondary);white-space:pre-line;">${escapeHtml(
                  (p.desc || '').trim()
                )}</div>
              </td>
              <td><span class="rate-pill ${bidFlash.box} ${bidFlash.val}">${
            p.bid && p.bid !== '--' ? escapeHtml(formatInr(p.bid)) : '--'
          }</span></td>
              <td><span class="rate-pill ${askFlash.box} ${askFlash.val}">${
            p.ask && p.ask !== '--' ? escapeHtml(formatInr(p.ask)) : '--'
          }</span></td>
              <td class="mono">${escapeHtml(formatInr(p.high))}</td>
              <td class="mono">${escapeHtml(formatInr(p.low))}</td>
              <td><span class="diff-badge ${diffCls}">${diffNum !== null ? `${diffNum > 0 ? '+' : ''}${diffNum}` : '--'}</span></td>
              <td><button type="button" class="calc-mini-btn" data-calc-id="${p.id}">Calc</button></td>
            </tr>
          `;
        })
        .join('');

      container.innerHTML = `
        <div class="terminal-table-wrap">
          <table class="terminal-table">
            <thead>
              <tr>
                <th>PRODUCT &amp; TERMS</th>
                <th>BUY</th>
                <th>SELL</th>
                <th>HIGH</th>
                <th>LOW</th>
                <th>T-CHANGE</th>
                <th>ACTION</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
      return;
    }

    container.className = 'products-grid';
    container.innerHTML = list
      .map((p) => {
        const isSilver = p.src === 'silver';
        const bidFlash = getFlashClass(`prod:${p.id}:bid`);
        const askFlash = getFlashClass(`prod:${p.id}:ask`);
        const diffNum = toNum(p.diff);
        const diffCls = diffNum > 0 ? 'pos' : diffNum < 0 ? 'neg' : 'flat';

        return `
          <article class="product-card">
            <div class="prod-head">
              <h4 class="prod-title">${escapeHtml(p.name)}</h4>
              <div class="prod-badges">
                <span class="metal-pill ${isSilver ? 'silver' : 'gold'}">${isSilver ? 'SILVER' : 'GOLD'}</span>
                <span class="diff-badge ${diffCls}">${diffNum !== null ? `${diffNum > 0 ? '+' : ''}${diffNum}` : '--'}</span>
              </div>
            </div>
            <p class="prod-desc">${escapeHtml((p.desc || '').trim())}</p>
            <div class="prod-rates">
              <div class="price-box ${bidFlash.box}">
                <span class="lbl">BUY</span>
                <span class="val ${bidFlash.val}">${p.bid && p.bid !== '--' ? escapeHtml(formatInr(p.bid)) : '--'}</span>
              </div>
              <div class="price-box ${askFlash.box}">
                <span class="lbl">SELL</span>
                <span class="val ${askFlash.val}">${p.ask && p.ask !== '--' ? escapeHtml(formatInr(p.ask)) : '--'}</span>
              </div>
            </div>
            <div class="prod-foot">
              <span class="mono">L: ${escapeHtml(formatInr(p.low))} · H: ${escapeHtml(formatInr(p.high))}</span>
              <button type="button" class="calc-mini-btn" data-calc-id="${p.id}">Calculate</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderCoins() {
    const filtered = state.coins.filter((c) => {
      if (state.ui.coinFilter === 'gold') return c.src === 'gold';
      if (state.ui.coinFilter === 'silver') return c.src === 'silver';
      return true;
    });

    if (filtered.length === 0) {
      $('#coinsGrid').innerHTML = '<div class="empty-state">No coins currently available.</div>';
      return;
    }

    $('#coinsGrid').innerHTML = filtered
      .map((c) => {
        const isGold = c.src === 'gold';
        const askFlash = getFlashClass(`coin:${c.id}:ask`);
        return `
          <article class="coin-card ${askFlash.box}">
            <div class="coin-head">
              <div class="coin-disc ${isGold ? 'gold' : 'silver'}">${isGold ? '24K' : '999'}</div>
              <div class="coin-name">${escapeHtml(c.name)}</div>
            </div>
            <div class="coin-specs">
              <span class="spec-chip">Purity: ${escapeHtml(c.purity || '--')}</span>
              <span class="spec-chip">Wt: ${escapeHtml((c.weight || '--').trim())}</span>
            </div>
            <div class="coin-prices">
              <span class="ask ${askFlash.val}">${escapeHtml(formatInr(c.ask))}</span>
              <span class="bid">Buy: ${escapeHtml(formatInr(c.bid))}</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function populateCalculatorSelect() {
    const select = $('#calcProductSelect');
    const prevVal = select.value;
    const valid = state.products.filter((p) => toNum(p.ask) !== null || toNum(p.bid) !== null);
    if (valid.length === 0) return;

    select.innerHTML = valid
      .map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${p.src === 'silver' ? 'Silver' : 'Gold'})</option>`)
      .join('');

    if (prevVal && valid.some((p) => String(p.id) === String(prevVal))) {
      select.value = prevVal;
    } else {
      const def = valid.find((p) => p.iv) || valid[0];
      if (def) select.value = String(def.id);
    }
  }

  function calculateBullionTotal() {
    const select = $('#calcProductSelect');
    const prod = state.products.find((p) => String(p.id) === String(select.value));
    if (!prod) return;

    const side = $('#calcRateSide').value;
    const rawRate = side === 'bid' ? toNum(prod.bid) ?? toNum(prod.ask) : toNum(prod.ask) ?? toNum(prod.bid);
    if (rawRate === null) return;

    const basis = $('#calcBaseUnit').value;
    const baseGrams =
      basis === '10g' ? 10 : basis === '1000g' ? 1000 : prod.src === 'silver' ? 1000 : 10;

    const perGram = rawRate / baseGrams;
    const weight = Math.max(0, Number($('#calcWeight').value) || 0);
    const unit = $('#calcUnit').value;
    const unitGrams = unit === 'kg' ? 1000 : unit === '10g' ? 10 : unit === 'tola' ? 11.6638 : 1;
    const totalGrams = weight * unitGrams;

    const making = Number($('#calcMaking').value) || 0;
    const baseValue = perGram * totalGrams + making;
    const addGst = $('#calcAddGst').checked;
    const gstAmount = addGst ? baseValue * 0.03 : 0;
    const grandTotal = baseValue + gstAmount;

    $('#calcUnitRate').textContent = `${formatInr(rawRate)} / ${baseGrams === 1000 ? '1kg' : '10g'}`;
    $('#calcPerGram').textContent = formatInr(perGram, 2);
    $('#calcBaseTotal').textContent = formatInr(baseValue, 0);
    $('#calcGstAmount').textContent = formatInr(gstAmount, 0);
    $('#calcGrandTotal').textContent = formatInr(grandTotal, 0);

    const alreadyGst = /gst\s*paid/i.test(prod.desc || '');
    $('#calcGstNote').textContent = alreadyGst
      ? 'Note: This product quote already states 3% GST Paid'
      : 'Toggle if 3% GST needs to be added on top';
  }

  function renderBankDetails() {
    const box = $('#bankDetailsContainer');
    if (!box) return;
    if (!Array.isArray(state.bankDetails) || state.bankDetails.length === 0) {
      box.innerHTML = '<div class="empty-state">No bank details published right now.</div>';
      return;
    }

    // Prefer HB entries or deduplicate identical account numbers
    const seen = new Set();
    const list = state.bankDetails.filter((b) => {
      const key = `${b.accountNumber}-${b.ifscCode}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    box.innerHTML = list
      .map(
        (b) => `
        <div class="bank-card">
          <div class="bank-head">
            <strong>${escapeHtml(b.bankName || 'Bank')}</strong>
            ${b.bankLogoUrl ? `<img src="${escapeHtml(b.bankLogoUrl)}" alt="${escapeHtml(b.bankName || 'Bank')}" loading="lazy" />` : ''}
          </div>
          <div class="kv-row"><span>Account Name</span><strong>${escapeHtml(b.accountName || '--')}</strong></div>
          <div class="kv-row">
            <span>Account No.</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <strong class="mono">${escapeHtml(b.accountNumber || '--')}</strong>
              <button type="button" class="copy-btn" data-copy="${escapeHtml(b.accountNumber || '')}">Copy</button>
            </div>
          </div>
          <div class="kv-row">
            <span>IFSC Code</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <strong class="mono">${escapeHtml(b.ifscCode || '--')}</strong>
              <button type="button" class="copy-btn" data-copy="${escapeHtml(b.ifscCode || '')}">Copy</button>
            </div>
          </div>
          <div class="kv-row"><span>Branch</span><strong>${escapeHtml(b.branchName || '--')}</strong></div>
        </div>
      `
      )
      .join('');
  }

  function renderContact() {
    const box = $('#contactContainer');
    if (!box) return;
    const c = state.contact;
    if (!c) {
      box.innerHTML = '<div class="empty-state">Waiting for trading desk details...</div>';
      return;
    }

    const items = [];
    const phones = [c.number1, c.number2, c.number3, c.number4, c.number5, c.number6, c.number7]
      .filter(Boolean)
      .filter((v, idx, arr) => arr.indexOf(v) === idx);

    if (phones.length > 0 || c.whatsAppNo) {
      items.push(`
        <div class="contact-item">
          <h4>Desk &amp; WhatsApp</h4>
          ${phones.map((p) => `<p><a href="tel:${escapeHtml(p.replace(/\s+/g, ''))}">📞 ${escapeHtml(p)}</a></p>`).join('')}
          ${
            c.whatsAppNo
              ? `<p><a href="https://wa.me/${escapeHtml(c.whatsAppNo.replace(/\D/g, ''))}" target="_blank" rel="noopener">💬 WhatsApp: ${escapeHtml(c.whatsAppNo)}</a></p>`
              : ''
          }
        </div>
      `);
    }

    const emails = [c.email1, c.email2].map((e) => (e || '').trim()).filter(Boolean);
    if (emails.length > 0) {
      items.push(`
        <div class="contact-item">
          <h4>Email</h4>
          ${emails.map((e) => `<p><a href="mailto:${escapeHtml(e)}">✉ ${escapeHtml(e)}</a></p>`).join('')}
        </div>
      `);
    }

    const addresses = [c.address1, c.address2, c.address3].map((a) => (a || '').trim()).filter(Boolean);
    if (addresses.length > 0) {
      items.push(`
        <div class="contact-item">
          <h4>Offices</h4>
          ${addresses.map((a, i) => `<p style="margin-bottom:6px;"><strong>Branch ${i + 1}:</strong> ${escapeHtml(a)}</p>`).join('')}
        </div>
      `);
    }

    box.innerHTML = items.join('') || '<div class="empty-state">No contact information published.</div>';
  }

  function renderUpdates() {
    const box = $('#updatesContainer');
    if (!box) return;
    if (!Array.isArray(state.updates) || state.updates.length === 0) {
      box.innerHTML = '<div class="empty-state">No market bulletins found for the selected dates.</div>';
      return;
    }

    box.innerHTML = state.updates
      .map((u) => {
        const dtStr = (u.modifiedDate || '').split('T')[0] || '';
        return `
          <article class="update-item">
            <time>${escapeHtml(dtStr)}</time>
            <h4>${escapeHtml(u.title || 'Market Update')}</h4>
            <p>${escapeHtml(u.description || '')}</p>
          </article>
        `;
      })
      .join('');
  }

  // =========================================================
  // State Ingestion & Tick Diffing
  // =========================================================
  function ingestRates(data) {
    const nextRef = Array.isArray(data.refProduct) ? data.refProduct : [];
    const nextProd = Array.isArray(data.products) ? data.products : [];

    let changed = false;
    for (const r of nextRef) {
      const prev = state.prevRates.ref[r.symbol];
      if (prev) {
        if (toNum(r.Bid) !== toNum(prev.Bid) || toNum(r.Ask) !== toNum(prev.Ask)) {
          changed = true;
        }
        recordFlash(`ref:${r.symbol}:bid`, r.Bid, prev.Bid);
        recordFlash(`ref:${r.symbol}:ask`, r.Ask, prev.Ask);
      }
      state.prevRates.ref[r.symbol] = r;
    }

    for (const p of nextProd) {
      const prev = state.prevRates.prod[p.id];
      if (prev) {
        if (toNum(p.bid) !== toNum(prev.bid) || toNum(p.ask) !== toNum(prev.ask)) {
          changed = true;
        }
        recordFlash(`prod:${p.id}:bid`, p.bid, prev.bid);
        recordFlash(`prod:${p.id}:ask`, p.ask, prev.ask);
      }
      state.prevRates.prod[p.id] = p;
    }

    if (changed) {
      canvasFX.triggerPulse();
    }

    const firstPopulation = state.products.length === 0 && nextProd.length > 0;
    state.products = nextProd;
    state.refProduct = nextRef;
    if (Array.isArray(data.refDetails)) state.refDetails = data.refDetails;
    if (data.history) state.history = data.history;

    renderStatus();
    renderTopTicker();
    renderHeroKpis();
    renderSpotGrid();
    renderProducts();

    if (firstPopulation) {
      populateCalculatorSelect();
    }
    if ($('#calcLiveSync').checked) {
      calculateBullionTotal();
    }
  }

  function ingestCoins(coins) {
    const nextCoins = Array.isArray(coins) ? coins : [];
    for (const c of nextCoins) {
      const prev = state.prevRates.coin[c.id];
      if (prev) {
        recordFlash(`coin:${c.id}:ask`, c.ask, prev.ask);
      }
      state.prevRates.coin[c.id] = c;
    }
    state.coins = nextCoins;
    renderCoins();
  }

  function ingestSnapshot(snap) {
    if (!snap) return;
    if (snap.meta) state.meta = snap.meta;
    if (snap.contact) state.contact = snap.contact;
    if (Array.isArray(snap.alerts)) state.alerts = snap.alerts;
    if (Array.isArray(snap.bankDetails)) state.bankDetails = snap.bankDetails;
    if (Array.isArray(snap.updates)) state.updates = snap.updates;

    ingestRates({
      products: snap.products || [],
      refProduct: snap.refProduct || [],
      refDetails: snap.refDetails || [],
      history: snap.history || {},
    });
    ingestCoins(snap.coins || []);
    renderAlerts();
    renderBankDetails();
    renderContact();
    renderUpdates();
  }

  // =========================================================
  // Live WebSocket Connection + Direct Browser SignalR Fallback (GitHub Pages)
  // =========================================================
  const SIGNALR_URL = 'wss://hbjodhpur.com:1001/bullion?user=Pride&auth=1&type=web';
  const SIGNALR_USER = 'Pride';
  const SIGNALR_RS = '\x1e';
  const MAX_HISTORY_POINTS = 60;

  function recordClientHistory(key, bidVal, askVal) {
    const ask = toNum(askVal);
    const bid = toNum(bidVal);
    const val = ask ?? bid;
    if (val === null) return;
    if (!state.history[key]) state.history[key] = [];
    const arr = state.history[key];
    const now = Date.now();
    const last = arr[arr.length - 1];
    if (!last || last.v !== val || now - last.t >= 2500) {
      arr.push({ t: now, v: val, bid, ask });
      if (arr.length > MAX_HISTORY_POINTS) arr.shift();
    }
  }

  async function decodeSignalRPayload(raw) {
    if (raw == null) return null;
    if (typeof raw === 'object') return raw;
    if (typeof raw !== 'string') return null;
    try {
      const bin = atob(raw);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([bytes]).stream().pipeThrough(ds);
      const text = await new Response(stream).text();
      return JSON.parse(text);
    } catch {
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }
  }

  function connectDirectSignalR() {
    let ws;
    let handshakeDone = false;
    let pingTimer = null;
    let msgQueue = Promise.resolve();

    const cleanup = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const handleFrame = async (part) => {
      let msg;
      try {
        msg = JSON.parse(part);
      } catch {
        return;
      }

      if (!handshakeDone) {
        handshakeDone = true;
        if (msg.error) {
          ws.close();
          return;
        }
        state.meta.connectionStatus = 'connected';
        renderStatus();
        ws.send(
          JSON.stringify({
            type: 1,
            target: 'client',
            arguments: [SIGNALR_USER],
            invocationId: '1',
          }) + SIGNALR_RS
        );
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 6 }) + SIGNALR_RS);
          }
        }, 15000);
        return;
      }

      if (msg.type === 6) {
        return; // SignalR ping
      }

      if (msg.type === 1 && Array.isArray(msg.arguments) && msg.arguments.length > 0) {
        const parsed = await decodeSignalRPayload(msg.arguments[0]);
        if (!parsed) return;

        if (msg.target === 'workerPublish') {
          const products = Array.isArray(parsed.products) ? parsed.products : [];
          const refProduct = Array.isArray(parsed.refProduct) ? parsed.refProduct : [];
          const refDetails = Array.isArray(parsed.refDetails) ? parsed.refDetails : [];

          for (const ref of refProduct) {
            if (ref?.symbol) recordClientHistory(`ref:${ref.symbol}`, ref.Bid, ref.Ask);
          }
          for (const prod of products) {
            if (prod?.id != null) recordClientHistory(`prod:${prod.id}`, prod.bid, prod.ask);
          }

          state.meta.connectionStatus = 'connected';
          state.meta.lastTickAt = new Date().toISOString();
          state.meta.tickCount = (state.meta.tickCount || 0) + 1;

          ingestRates({ products, refProduct, refDetails, history: state.history });
        } else if (msg.target === 'workerPublishCoin') {
          const coins = Array.isArray(parsed.products) ? parsed.products : [];
          ingestCoins(coins);
        } else if (msg.target === 'contactDetails') {
          state.contact = Array.isArray(parsed) ? parsed[0] || null : parsed;
          renderTopTicker();
          renderHeroKpis();
        } else if (msg.target === 'alertDetails') {
          state.alerts = Array.isArray(parsed) ? parsed : [];
          renderAlerts();
        }
      }
    };

    try {
      state.meta.connectionStatus = 'connecting';
      renderStatus();
      ws = new WebSocket(SIGNALR_URL);

      ws.onopen = () => {
        ws.send(JSON.stringify({ protocol: 'json', version: 1 }) + SIGNALR_RS);
      };

      ws.onmessage = (evt) => {
        const parts = String(evt.data || '')
          .split(SIGNALR_RS)
          .filter(Boolean);
        for (const part of parts) {
          msgQueue = msgQueue.then(() => handleFrame(part)).catch(() => {});
        }
      };

      ws.onclose = () => {
        cleanup();
        state.meta.connectionStatus = 'reconnecting';
        renderStatus();
        setTimeout(connectDirectSignalR, 3000);
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      state.meta.connectionStatus = 'reconnecting';
      renderStatus();
      setTimeout(connectDirectSignalR, 3000);
    }
  }

  function connectWebSocket() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.meta) state.meta = msg.meta;

        switch (msg.type) {
          case 'snapshot':
            ingestSnapshot(msg.data);
            break;
          case 'rates':
            ingestRates(msg.data);
            break;
          case 'coins':
            ingestCoins(msg.data?.coins || []);
            break;
          case 'contact':
            state.contact = msg.data?.contact || null;
            renderTopTicker();
            renderHeroKpis();
            renderContact();
            break;
          case 'alerts':
            state.alerts = msg.data?.alerts || [];
            renderAlerts();
            break;
          case 'status':
            renderStatus();
            break;
          default:
            break;
        }
      } catch (err) {
        console.warn('WS parse error:', err);
      }
    };

    ws.onclose = () => {
      state.meta.connectionStatus = 'reconnecting';
      renderStatus();
      setTimeout(connectWebSocket, 2500);
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  // =========================================================
  // UI Event Listeners
  // =========================================================
  function bindEvents() {
    // Product filter tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.ui.productFilter = btn.dataset.filter;
        renderProducts();
      });
    });

    // View mode switch
    document.querySelectorAll('.view-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.view-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.ui.productView = btn.dataset.view;
        renderProducts();
      });
    });

    // Search
    $('#productSearch').addEventListener('input', (e) => {
      state.ui.productSearch = e.target.value;
      renderProducts();
    });

    // Coin filter tabs
    document.querySelectorAll('.coin-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.coin-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.ui.coinFilter = btn.dataset.coinFilter;
        renderCoins();
      });
    });

    // Show next-month futures toggle
    $('#toggleNextMonthBtn').addEventListener('click', (e) => {
      state.ui.showNextMonth = !state.ui.showNextMonth;
      e.target.classList.toggle('active', state.ui.showNextMonth);
      e.target.textContent = state.ui.showNextMonth ? 'Hide Next-Month Futures' : 'Show Next-Month Futures';
      renderSpotGrid();
    });

    // FX toggle
    $('#fxToggleBtn').addEventListener('click', () => {
      state.ui.calmFx = !state.ui.calmFx;
      document.body.classList.toggle('calm-fx', state.ui.calmFx);
      $('#fxToggleLabel').textContent = state.ui.calmFx ? 'Calm FX' : 'Pulse FX';
    });

    // Delegated click for Calculate buttons & Copy buttons
    document.addEventListener('click', (e) => {
      const calcBtn = e.target.closest('[data-calc-id]');
      if (calcBtn) {
        const id = calcBtn.dataset.calcId;
        const select = $('#calcProductSelect');
        if ([...select.options].some((o) => o.value === String(id))) {
          select.value = String(id);
          calculateBullionTotal();
          $('#calculator-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
          showToast('Loaded live rate into calculator');
        }
      }

      const copyBtn = e.target.closest('[data-copy]');
      if (copyBtn) {
        const val = copyBtn.dataset.copy;
        if (val && navigator.clipboard) {
          navigator.clipboard.writeText(val).then(() => showToast(`Copied: ${val}`));
        }
      }
    });

    // Calculator inputs
    ['#calcProductSelect', '#calcRateSide', '#calcBaseUnit', '#calcWeight', '#calcUnit', '#calcMaking', '#calcAddGst'].forEach(
      (sel) => {
        $(sel).addEventListener('input', calculateBullionTotal);
        $(sel).addEventListener('change', calculateBullionTotal);
      }
    );

    // Updates date picker init & fetch
    const updFrom = $('#updFromDate');
    const updTo = $('#updToDate');
    const updBtn = $('#updSearchBtn');
    if (updFrom && updTo && updBtn) {
      const today = new Date();
      const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
      const toIso = (d) => d.toISOString().slice(0, 10);
      updFrom.value = toIso(weekAgo);
      updTo.value = toIso(today);

      updBtn.addEventListener('click', async () => {
        const from = updFrom.value.split('-').reverse().join('/');
        const to = updTo.value.split('-').reverse().join('/');
        try {
          const res = await fetch(`/api/updates?fromDate=${encodeURIComponent(from)}&toDate=${encodeURIComponent(to)}`);
          const json = await res.json();
          state.updates = Array.isArray(json?.data) ? json.data.slice().reverse() : [];
          renderUpdates();
        } catch {
          showToast('Failed to fetch market updates');
        }
      });
    }

    // Nav highlight
    document.querySelectorAll('.nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        document.querySelectorAll('.nav-link').forEach((l) => l.classList.remove('active'));
        link.classList.add('active');
      });
    });
  }

  function startClock() {
    const update = () => {
      const now = new Date();
      $('#istClock').textContent = now.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      });
    };
    update();
    setInterval(update, 1000);
  }

  // =========================================================
  // Banner Ads Renderer & Auto-Rotation
  // =========================================================
  function initBannerAds() {
    const slotState = { top: 0, mid: 0, bottom: 0 };
    const dismissed = new Set();
    const paused = new Set();

    function renderSlot(slotKey) {
      const container = document.querySelector(`.ad-banner-slot[data-slot="${slotKey}"]`);
      if (!container) return;
      if (dismissed.has(slotKey)) {
        container.classList.add('hidden');
        container.innerHTML = '';
        return;
      }

      const cfg = BANNER_ADS[slotKey];
      if (!cfg) {
        container.classList.add('hidden');
        return;
      }

      if (cfg.type === 'html' && cfg.html) {
        container.innerHTML = `
          <div class="ad-card">
            <div style="flex:1;min-width:0;">${cfg.html}</div>
            <button type="button" class="ad-close-btn" data-ad-close="${slotKey}" title="Hide ad" aria-label="Hide ad">×</button>
          </div>
        `;
        return;
      }

      if (cfg.type === 'image' && cfg.imageUrl) {
        container.innerHTML = `
          <div class="ad-image-wrap">
            <a href="${escapeHtml(cfg.ctaHref || '#')}" target="_blank" rel="noopener sponsored">
              <img src="${escapeHtml(cfg.imageUrl)}" alt="${escapeHtml(cfg.alt || 'Sponsored Banner')}" loading="lazy" />
            </a>
            <button type="button" class="ad-close-btn" data-ad-close="${slotKey}" title="Hide ad" aria-label="Hide ad">×</button>
          </div>
        `;
        return;
      }

      const slides = Array.isArray(cfg.slides) ? cfg.slides : [];
      if (slides.length === 0) {
        container.classList.add('hidden');
        return;
      }

      const idx = slotState[slotKey] % slides.length;
      const slide = slides[idx];
      const themeCls = slide.theme === 'silver' ? 'silver-theme' : '';
      const dotsHtml =
        slides.length > 1
          ? `<div class="ad-dots">${slides
              .map(
                (_, i) =>
                  `<button type="button" class="ad-dot-btn ${i === idx ? 'active' : ''}" data-ad-dot="${slotKey}:${i}" aria-label="Slide ${
                    i + 1
                  }"></button>`
              )
              .join('')}</div>`
          : '';

      container.innerHTML = `
        <div class="ad-card ${themeCls}">
          <div class="ad-left">
            <div class="ad-icon" aria-hidden="true">${escapeHtml(slide.icon || '🪙')}</div>
            <div class="ad-copy">
              <div class="ad-meta-row">
                <span class="ad-badge">${escapeHtml(slide.badge || 'SPONSORED')}</span>
                <span class="ad-sponsor">${escapeHtml(slide.sponsor || '')}</span>
              </div>
              <div class="ad-title">${escapeHtml(slide.title || '')}</div>
              <div class="ad-desc">${escapeHtml(slide.desc || '')}</div>
            </div>
          </div>
          <div class="ad-actions">
            ${dotsHtml}
            <a href="${escapeHtml(slide.ctaHref || '#')}" class="ad-cta">${escapeHtml(slide.ctaText || 'Learn More')}</a>
            <button type="button" class="ad-close-btn" data-ad-close="${slotKey}" title="Hide ad" aria-label="Hide ad">×</button>
          </div>
        </div>
      `;
    }

    ['top', 'mid', 'bottom'].forEach((slotKey) => {
      renderSlot(slotKey);
      const container = document.querySelector(`.ad-banner-slot[data-slot="${slotKey}"]`);
      if (container) {
        container.addEventListener('mouseenter', () => paused.add(slotKey));
        container.addEventListener('mouseleave', () => paused.delete(slotKey));
      }
    });

    document.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-ad-close]');
      if (closeBtn) {
        const key = closeBtn.dataset.adClose;
        dismissed.add(key);
        renderSlot(key);
        return;
      }
      const dotBtn = e.target.closest('[data-ad-dot]');
      if (dotBtn) {
        const [key, idxStr] = dotBtn.dataset.adDot.split(':');
        slotState[key] = Number(idxStr) || 0;
        renderSlot(key);
      }
    });

    setInterval(() => {
      ['top', 'mid', 'bottom'].forEach((slotKey) => {
        if (dismissed.has(slotKey) || paused.has(slotKey)) return;
        const cfg = BANNER_ADS[slotKey];
        if (cfg?.type === 'promo' && Array.isArray(cfg.slides) && cfg.slides.length > 1) {
          slotState[slotKey] = (slotState[slotKey] + 1) % cfg.slides.length;
          renderSlot(slotKey);
        }
      });
    }, 6500);
  }

  // =========================================================
  // Boot
  // =========================================================
  async function boot() {
    bindEvents();
    initBannerAds();
    startClock();
    let hasBackend = false;
    try {
      const res = await fetch('./api/snapshot');
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const snap = await res.json();
        ingestSnapshot(snap);
        hasBackend = true;
      }
    } catch {
      hasBackend = false;
    }

    if (hasBackend) {
      connectWebSocket();
    } else {
      connectDirectSignalR();
    }
  }

  boot();
})();

