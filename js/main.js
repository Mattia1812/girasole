(() => {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const gv = document.getElementById('glow'), gctx = gv.getContext('2d');   // bagliore: copia piccola e sfocata
  const GS = 5;
  const msg = document.getElementById('msg');
  const subEl = document.getElementById('sub');

  const params = new URLSearchParams(location.search);
  const DBG = params.has('dbg');
  const hourParam = params.get('ora');
  const validHourParam = hourParam !== null && /^(?:[01]?\d|2[0-3])$/.test(hourParam);
  let simulatedMinutes = validHourParam ? Number(hourParam) * 60 : null;
  const demoMode = params.get('demo') === '1';
  const invalidHourParam = hourParam !== null && simulatedMinutes === null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timePreview = document.getElementById('time-preview');
  const previewSlider = document.getElementById('preview-slider');
  const previewHour = document.getElementById('preview-hour');
  const previewPlay = document.getElementById('preview-play');
  const previewLive = document.getElementById('preview-live');

  const FONT = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
  let W, H, dpr, cw, ch, fs, cx, cy, U, cols, rows;
  let ZB, PID, V, UU, SS, TC, TR;                       // z-buffer e attributi per cella

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    gv.width = Math.ceil(W / GS); gv.height = Math.ceil(H / GS);
    U = Math.min(W * 0.17, H * 0.12);             // raggio del girasole in pixel
    cw = Math.max(3.4, (U * 2) / 100);           // il girasole è largo ~100 caratteri
    ch = cw * 1.8; fs = cw / 0.6;
    cx = W / 2; cy = H * (H > W ? 0.43 : 0.41);
    cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
    const n = cols * rows;
    ZB = new Float32Array(n); PID = new Int16Array(n); V = new Float32Array(n);
    UU = new Float32Array(n); SS = new Float32Array(n);
    TC = new Int16Array(n); TR = new Int16Array(n);        // coordinate di superficie per il testo
    atlas = new Map(); gW = Math.ceil((cw + 2) * dpr); gH = Math.ceil((ch + 2) * dpr);
  }
  /* cache dei caratteri già disegnati (molto più veloce di fillText per ogni cella) */
  let atlas = new Map(), gW = 0, gH = 0;
  function glyph(chr, hue, sat, light) {
    const key = chr + '|' + hue + '|' + sat + '|' + light;
    let g = atlas.get(key);
    if (!g) {
      g = document.createElement('canvas'); g.width = gW; g.height = gH;
      const x = g.getContext('2d');
      x.font = `bold ${fs * dpr}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = `hsl(${hue},${sat}%,${light}%)`;
      x.fillText(chr, gW / 2, gH / 2);
      atlas.set(key, g);
    }
    return g;
  }
  addEventListener('resize', resize);
  resize();

  /* ───── utilità ───── */
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const RAD = Math.PI / 180;
  const SUNSET_HORIZON = -0.833 * RAD;
  const TWILIGHT_END = -6 * RAD;
  const normalizeRadians = angle => (angle % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);

  function hillSurfaceY(x) {
    const nx = clamp(x / W * 2 - 1, -1, 1);
    return H * (0.78 - 0.10 * Math.pow(Math.max(0, 1 - nx * nx), 1.4) + 0.008 * nx);
  }

  function drawHill(alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let col = 0; col <= cols; col++) {
      const x = Math.min(W, col * cw);
      ctx.lineTo(x, hillSurfaceY(x));
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    const ground = ctx.createLinearGradient(0, H * 0.66, 0, H);
    ground.addColorStop(0, '#101b0d');
    ground.addColorStop(0.45, '#17270f');
    ground.addColorStop(1, '#080d06');
    ctx.fillStyle = ground;
    ctx.fill();

    ctx.beginPath();
    for (let col = 0; col <= cols; col++) {
      const x = Math.min(W, col * cw);
      if (col === 0) ctx.moveTo(x, hillSurfaceY(x));
      else ctx.lineTo(x, hillSurfaceY(x));
    }
    ctx.strokeStyle = 'rgba(126,176,77,.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    for (let col = 0; col < cols; col += 2) {
      const x = col * cw, surface = hillSurfaceY(x), seed = hash(col, 17);
      for (let band = 1; band <= 3; band++) {
        const detail = hash(col + band * 31, band);
        if (detail < 0.34) continue;
        const row = Math.floor(surface / ch) + band * 2 + Math.floor(seed * 2);
        if (row >= rows - 1) continue;
        const chr = detail < 0.52 ? '.' : detail < 0.76 ? '/' : '\\';
        const g = glyph(chr, 104, 54, 22 + Math.floor(seed * 10));
        ctx.drawImage(g, x - 1, row * ch - 1, gW / dpr, gH / dpr);
      }
    }
    ctx.restore();
  }

  function drawDaySky(alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = 'destination-over';
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.80);
    sky.addColorStop(0, '#18375f');
    sky.addColorStop(0.52, '#4385a0');
    sky.addColorStop(0.84, '#d6a46b');
    sky.addColorStop(1, '#f0ce8b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawDayClouds(alpha) {
    const shape = [
      '     .----.     ',
      '   .(      ).   ',
      ' .(   ~~~~   ). ',
      '(______________)',
    ];
    const width = Math.max(...shape.map(row => row.length));
    function cloud(x, y, scale, opacity) {
      ctx.save();
      ctx.globalAlpha = alpha * opacity;
      for (let row = 0; row < shape.length; row++) {
        for (let col = 0; col < shape[row].length; col++) {
          const chr = shape[row][col];
          if (chr === ' ') continue;
          const light = chr === '~' ? 94 : chr === '_' ? 86 : 91;
          const g = glyph(chr, 42, 42, light);
          const dx = x + (col - (width - 1) / 2) * cw * scale;
          const dy = y + (row - (shape.length - 1) / 2) * ch * scale;
          ctx.drawImage(g, dx - cw * scale / 2, dy - ch * scale / 2, gW / dpr * scale, gH / dpr * scale);
        }
      }
      ctx.restore();
    }
    cloud(W * 0.20, H * 0.20, 2.4, 0.82);
    cloud(W * 0.79, H * 0.29, 1.8, 0.68);
    cloud(W * 0.53, H * 0.13, 1.4, 0.58);
  }

  function drawNightSky(time, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.max(10, fs)}px ${FONT}`;
    for (let i = 0; i < 80; i++) {
      const x = hash(i, 41) * W, y = hash(i, 73) * H * 0.58;
      if (i === 13) {
        const pulse = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(time * 1.8));
        ctx.save();
        ctx.globalAlpha = alpha * pulse;
        ctx.font = `bold ${Math.max(14, fs * 1.8)}px ${FONT}`;
        ctx.fillStyle = '#fff8c9';
        ctx.shadowColor = '#ffe27a';
        ctx.shadowBlur = fs * 1.5;
        ctx.fillText('+', x, y);
        ctx.restore();
        continue;
      }
      const twinkle = 0.45 + 0.45 * (0.5 + 0.5 * Math.sin(time * 0.5 + i));
      ctx.fillStyle = `rgba(255,235,185,${twinkle})`;
      ctx.fillText(i % 13 === 0 ? '+' : '.', x, y);
    }
    ctx.restore();
    const hemisphere = latitude < 0 ? -1 : 1;
    const moonAzimuth = visualSunPosition ? normalizeRadians(visualSunPosition.azimuth + Math.PI) : Math.PI / 2;
    const moonRadius = Math.max(fs * 4, U * 0.20);
    const moonX = clamp(cx - hemisphere * Math.sin(moonAzimuth) * W * 0.36, moonRadius * 1.5, W - moonRadius * 1.5);
    drawCelestialBody(moonX, H * 0.22, moonRadius, 'moon', alpha);
  }

  function drawCelestialBody(x, y, radius, type, alpha) {
    const centerCol = Math.round(x / cw), centerRow = Math.round(y / ch);
    const reach = type === 'sun' ? 1.42 : 1;
    const colRadius = Math.ceil(radius * reach / cw) + 1;
    const rowRadius = Math.ceil(radius * reach / ch) + 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let row = centerRow - rowRadius; row <= centerRow + rowRadius; row++) {
      for (let col = centerCol - colRadius; col <= centerCol + colRadius; col++) {
        const dx = (col * cw + cw / 2 - x) / radius;
        const dy = (row * ch + ch / 2 - y) / radius;
        const distance = Math.hypot(dx, dy);
        let chr, hue, saturation, lightness;
        if (type === 'moon') {
          const innerDistance = Math.hypot(dx - 0.4, dy);
          if (distance > 1 || innerDistance < 0.78) continue;
          const edge = distance > 0.84;
          chr = edge ? (dy < -0.2 ? '/' : dy > 0.2 ? '\\' : '|') : innerDistance < 0.94 ? '(' : (hash(col, row) < 0.5 ? '.' : 'o');
          hue = 46; saturation = 52; lightness = edge ? 68 : 82;
        } else {
          const inCore = distance <= 0.72;
          const inRay = distance >= 0.92 && distance <= 1.42 &&
            Math.min(Math.abs(dx), Math.abs(dy), Math.abs(dx - dy), Math.abs(dx + dy)) < 0.12;
          if (!inCore && !inRay) continue;
          if (inRay) {
            if (Math.abs(dx) < 0.12) chr = '|';
            else if (Math.abs(dy) < 0.12) chr = '-';
            else chr = dx * dy > 0 ? '\\' : '/';
            hue = 48; saturation = 92; lightness = 72;
          } else if (distance < 0.36) {
            chr = hash(col, row) < 0.5 ? '+' : '*';
            hue = 48; saturation = 100; lightness = 72 + Math.floor(hash(row, col) * 6);
          } else {
            chr = hash(col, row) < 0.5 ? '+' : '*';
            hue = 46; saturation = 96; lightness = 64 + Math.floor(hash(row, col) * 14);
          }
        }
        const g = glyph(chr, hue, saturation, lightness);
        ctx.drawImage(g, col * cw - 1, row * ch - 1, gW / dpr, gH / dpr);
      }
    }
    ctx.restore();
  }

  function getBloomGeometry(scale, bloom) {
    const camera = lerp(0.40, 0.88, Math.pow(bloom, 1.6));
    const zc = lerp(0.45, 0.14, Math.pow(bloom, 1.3));
    const centerZ = 0.05 + Math.cos(headTilt) * 0.05;
    const flowerSize = U * scale * bloom;
    return {
      centerY: cy - (centerZ * Math.cos(camera) - zc) * U * scale,
      innerRadius: flowerSize * 0.22,
      outerRadius: flowerSize * 0.87,
    };
  }

  function getSunScreenPosition(bloom) {
    if (!visualSunPosition || visualSunPosition.elevation <= SUNSET_HORIZON) return null;
    const hemisphere = latitude < 0 ? -1 : 1;
    const x = cx - hemisphere * Math.sin(visualSunPosition.azimuth) * W * 0.40;
    const radius = Math.min(Math.max(fs * 5.5, U * 0.42), Math.min(W, H) * 0.12);
    const geometry = getBloomGeometry(1, bloom);
    const clearY = geometry.centerY - geometry.outerRadius - radius * 1.42 - 12;
    const y = Math.min(H * (0.25 - Math.sin(visualSunPosition.elevation) * 0.10), clearY);
    if (x <= 12 || x >= W - 12 || y <= 12 || y >= H - 12) return null;
    return { x, y, radius };
  }

  function drawSun(alpha, bloom) {
    const position = getSunScreenPosition(bloom);
    if (!position) return;
    const visibility = ease((visualSunPosition.elevation - SUNSET_HORIZON) / -SUNSET_HORIZON);
    drawCelestialBody(position.x, position.y, position.radius, 'sun', alpha * visibility);
  }

  function drawAsciiBloom(scale, bloom) {
    if (bloom <= 0.015) return;
    const geometry = getBloomGeometry(scale, bloom);
    const { centerY, innerRadius, outerRadius } = geometry;
    const flowerSize = U * scale * bloom;
    const petalWidth = flowerSize * 0.13;
    const petalCount = 16;
    const phrase = CONFIG.phrase;
    const sun = getSunScreenPosition(bloom);
    const sunDX = sun ? sun.x - cx : 0;
    const sunDY = sun ? sun.y - centerY : -1;
    const sunLength = Math.hypot(sunDX, sunDY) || 1;
    const sunX = sunDX / sunLength, sunY = sunDY / sunLength;
    const compression = Math.max(0.72, Math.cos(headTilt));
    const verticalScale = Math.sqrt(1 + (compression * compression - 1) * sunY * sunY);
    function toScreen(x, y) {
      const towardSun = x * sunX + y * sunY;
      return {
        x: x + (compression - 1) * towardSun * sunX,
        y: y + (compression - 1) * towardSun * sunY,
      };
    }
    function toFlower(x, y) {
      const towardSun = x * sunX + y * sunY;
      const expansion = 1 / compression - 1;
      return {
        x: x + expansion * towardSun * sunX,
        y: y + expansion * towardSun * sunY,
      };
    }

    ctx.save();
    const flowerBlend = ease(bloom / 0.35);
    ctx.globalAlpha = scale * flowerBlend;
    const stemBlend = ease((bloom - 0.4) / 0.3);
    if (stemBlend > 0) {
      ctx.globalAlpha = scale * stemBlend;
      const startY = centerY + outerRadius * verticalScale - ch * 0.55;
      const endY = hillSurfaceY(cx) - ch;
      for (let y = startY; y < endY; y += ch) {
        const row = Math.round(y / ch);
        const g = glyph('|', 128, 78, 54 + Math.floor(hash(row, 53) * 10));
        const glyphWidth = gW / dpr;
        for (const offset of [-cw, 0, cw]) {
          ctx.drawImage(g, cx + offset - glyphWidth / 2, row * ch - 1, glyphWidth, gH / dpr);
        }
      }
      ctx.globalAlpha = scale * flowerBlend;
    }
    for (let petal = 0; petal < petalCount; petal++) {
      const angle = petal * Math.PI * 2 / petalCount - Math.PI / 2;
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const sideX = -dy * petalWidth, sideY = dx * petalWidth;
      const boundPoints = [
        toScreen(dx * innerRadius, dy * innerRadius),
        toScreen(dx * outerRadius, dy * outerRadius),
        toScreen(dx * (innerRadius + outerRadius) / 2 + sideX, dy * (innerRadius + outerRadius) / 2 + sideY),
        toScreen(dx * (innerRadius + outerRadius) / 2 - sideX, dy * (innerRadius + outerRadius) / 2 - sideY),
      ];
      const minX = cx + Math.min(...boundPoints.map(point => point.x)) - cw;
      const maxX = cx + Math.max(...boundPoints.map(point => point.x)) + cw;
      const minY = centerY + Math.min(...boundPoints.map(point => point.y)) - ch;
      const maxY = centerY + Math.max(...boundPoints.map(point => point.y)) + ch;
      const minCol = Math.max(0, Math.floor(minX / cw));
      const maxCol = Math.min(cols - 1, Math.ceil(maxX / cw));
      const minRow = Math.max(0, Math.floor(minY / ch));
      const maxRow = Math.min(rows - 1, Math.ceil(maxY / ch));

      for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
          const screenX = col * cw + cw / 2 - cx;
          const screenY = row * ch + ch / 2 - centerY;
          const point = toFlower(screenX, screenY);
          const x = point.x, y = point.y;
          const along = x * dx + y * dy;
          const t = (along - innerRadius) / (outerRadius - innerRadius);
          if (t <= 0 || t >= 1) continue;
          const side = -x * dy + y * dx;
          const width = Math.min(
            petalWidth * Math.pow(Math.sin(Math.PI * t), 0.72),
            along * Math.sin(Math.PI / petalCount) * 0.98
          );
          if (Math.abs(side) > width) continue;

          const edge = Math.abs(side) > width * 0.72 || t > 0.94;
          const charIndex = (Math.floor(t * phrase.length * 2) + petal * 3 + row) % phrase.length;
          const chr = edge ? (t > 0.94 ? '*' : ':') : (phrase[charIndex] === ' ' ? '.' : phrase[charIndex]);
          const hue = edge ? 50 : 60;
          const light = edge ? 50 : 56 + Math.round(12 * Math.sin(Math.PI * t));
          const g = glyph(chr, hue, 100, light);
          ctx.drawImage(g, col * cw - 1, row * ch - 1, gW / dpr, gH / dpr);
        }
      }
    }

    ctx.beginPath();
    ctx.ellipse(cx, centerY, innerRadius * compression, innerRadius, Math.atan2(sunY, sunX), 0, Math.PI * 2);
    const centerFill = ctx.createRadialGradient(cx, centerY, innerRadius * 0.12, cx, centerY, innerRadius);
    centerFill.addColorStop(0, 'rgba(83,48,25,.78)');
    centerFill.addColorStop(0.72, 'rgba(112,69,32,.67)');
    centerFill.addColorStop(1, 'rgba(165,112,48,.40)');
    ctx.fillStyle = centerFill;
    ctx.fill();

    const centerCol = Math.round(cx / cw);
    const centerRow = Math.round(centerY / ch);
    const radiusCols = Math.ceil(innerRadius / cw);
    const radiusRows = Math.ceil(innerRadius / ch);
    for (let row = Math.max(0, centerRow - radiusRows); row <= Math.min(rows - 1, centerRow + radiusRows); row++) {
      for (let col = Math.max(0, centerCol - radiusCols); col <= Math.min(cols - 1, centerCol + radiusCols); col++) {
        const point = toFlower(col * cw + cw / 2 - cx, row * ch + ch / 2 - centerY);
        const x = point.x / innerRadius;
        const y = point.y / innerRadius;
        const distance = Math.hypot(x, y);
        if (distance > 1) continue;
        const edge = distance > 0.84;
        const chr = edge ? (x < 0 ? '(' : ')') : (hash(col, row) < 0.5 ? 'o' : '*');
        const g = glyph(chr, edge ? 36 : 30, 94, edge ? 58 : 44 + Math.round(12 * hash(row, col)));
        ctx.drawImage(g, col * cw - 1, row * ch - 1, gW / dpr, gH / dpr);
      }
    }
    ctx.restore();
  }

  function getSunPosition(timestamp, latitude, longitude) {
    const julianDay = timestamp / 86400000 + 2440587.5;
    const days = julianDay - 2451545;
    const meanLongitude = (280.46 + 0.9856474 * days) * RAD;
    const meanAnomaly = (357.528 + 0.9856003 * days) * RAD;
    const eclipticLongitude = meanLongitude + (1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * RAD;
    const obliquity = (23.439 - 0.0000004 * days) * RAD;
    const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLongitude), Math.cos(eclipticLongitude));
    const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
    const siderealTime = normalizeRadians((280.46061837 + 360.98564736629 * days) * RAD);
    const hourAngle = Math.atan2(
      Math.sin(siderealTime + longitude * RAD - rightAscension),
      Math.cos(siderealTime + longitude * RAD - rightAscension)
    );
    const lat = latitude * RAD;
    const elevation = Math.asin(clamp(
      Math.sin(lat) * Math.sin(declination) +
      Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle),
      -1,
      1
    ));
    const azimuth = normalizeRadians(
      Math.atan2(
        Math.sin(hourAngle),
        Math.cos(hourAngle) * Math.sin(lat) - Math.tan(declination) * Math.cos(lat)
      ) + Math.PI
    );
    return { azimuth, elevation };
  }

  let latitude = null, longitude = null, sunPosition = null, visualSunPosition = null;
  let sunStatusText = '';
  let targetHeadAzimuth = Math.PI / 2, headAzimuth = targetHeadAzimuth;
  let targetHeadTilt = 0, headTilt = 0;
  function showSunStatus(text) {
    sunStatusText = text;
    if (!locked) {
      subEl.textContent = text;
      msg.classList.add('on');
    }
  }

  function updateSunPosition() {
    if (latitude === null || longitude === null) return;
    const timestamp = new Date();
    if (simulatedMinutes !== null) {
      const minuteOfDay = Math.floor(simulatedMinutes);
      timestamp.setHours(Math.floor(minuteOfDay / 60), minuteOfDay % 60, 0, 0);
    }
    sunPosition = getSunPosition(timestamp.getTime(), latitude, longitude);
    const minuteOfDay = simulatedMinutes === null ? 0 : Math.floor(simulatedMinutes);
    const simulationTime = `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;
    const currentTime = simulatedMinutes === null
      ? `${String(timestamp.getHours()).padStart(2, '0')}:${String(timestamp.getMinutes()).padStart(2, '0')}`
      : simulationTime;
    const simulationPrefix = simulatedMinutes === null ? `${currentTime} · ` : `Prova ${simulationTime} · `;
    if (sunPosition.elevation > TWILIGHT_END) {
      targetHeadAzimuth = sunPosition.azimuth;
      targetHeadTilt = clamp(Math.PI / 2 - sunPosition.elevation, 0, 42 * RAD);
      if (sunPosition.elevation > 0) {
        showSunStatus(`${simulationPrefix}${simulatedMinutes === null ? 'Giorno' : 'giorno'} · il girasole segue il Sole`);
      } else {
        showSunStatus(`${simulationPrefix}Crepuscolo · il girasole si sta chiudendo`);
      }
    } else {
      targetHeadAzimuth = headAzimuth;
      targetHeadTilt = 40 * RAD;
      showSunStatus(`${simulationPrefix}${simulatedMinutes === null ? 'Notte' : 'notte'} · il girasole è chiuso`);
    }
  }

  function setupTimePreview() {
    if (!demoMode) return;
    timePreview.hidden = false;
    const now = new Date();
    previewSlider.value = String(simulatedMinutes === null ? now.getHours() * 60 + now.getMinutes() : simulatedMinutes);
    let playbackFrame = null;

    function updatePreviewLabel() {
      const minuteOfDay = Number(previewSlider.value);
      previewHour.value = `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;
    }

    function stopPlayback() {
      if (playbackFrame !== null) cancelAnimationFrame(playbackFrame);
      playbackFrame = null;
      previewPlay.textContent = 'Riproduci giornata';
    }

    updatePreviewLabel();
    previewSlider.addEventListener('input', () => {
      stopPlayback();
      simulatedMinutes = Number(previewSlider.value);
      updatePreviewLabel();
      if (latitude === null || longitude === null) {
        showSunStatus('Consenti la posizione per simulare il percorso del Sole.');
        return;
      }
      updateSunPosition();
    });
    previewPlay.addEventListener('click', () => {
      if (playbackFrame !== null) {
        stopPlayback();
        return;
      }

      const startTime = performance.now();
      const duration = 24000;
      previewPlay.textContent = 'Interrompi riproduzione';
      function advanceDay(now) {
        const progress = clamp((now - startTime) / duration);
        simulatedMinutes = Math.min(1439, progress * 1440);
        previewSlider.value = String(Math.floor(simulatedMinutes));
        updatePreviewLabel();
        updateSunPosition();
        if (progress < 1) playbackFrame = requestAnimationFrame(advanceDay);
        else stopPlayback();
      }
      playbackFrame = requestAnimationFrame(advanceDay);
    });
    previewLive.addEventListener('click', () => {
      stopPlayback();
      simulatedMinutes = null;
      const currentTime = new Date();
      previewSlider.value = String(currentTime.getHours() * 60 + currentTime.getMinutes());
      updatePreviewLabel();
      updateSunPosition();
    });
  }

  function startSunTracking() {
    if (invalidHourParam && !demoMode) {
      showSunStatus('Ora non valida: usa ?ora=0 fino a ?ora=23.');
      return;
    }
    if (!window.isSecureContext) {
      showSunStatus('Per seguire il Sole, apri il sito con HTTPS o con Live Server.');
      return;
    }
    if (!navigator.geolocation) {
      showSunStatus('Questo browser non supporta la geolocalizzazione.');
      return;
    }
    showSunStatus('Consenti la posizione per orientare il girasole verso il Sole.');
    navigator.geolocation.watchPosition(
      position => {
        latitude = position.coords.latitude;
        longitude = position.coords.longitude;
        updateSunPosition();
      },
      error => {
        const messages = {
          1: 'Accesso alla posizione negato: abilitalo per seguire il Sole.',
          2: 'Posizione non disponibile: controlla le impostazioni del dispositivo.',
          3: 'Richiesta posizione scaduta: ricarica la pagina per riprovare.',
        };
        showSunStatus(messages[error.code] || 'Impossibile determinare la posizione.');
      },
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 15000 }
    );
    setInterval(updateSunPosition, 60000);
  }

  /* ───── intro e apertura iniziale ───── */
  let visualBloom = null;
  function timeline(t, deltaTime) {
    const hour = simulatedMinutes === null
      ? new Date().getHours()
      : simulatedMinutes / 60;
    const elevation = sunPosition
      ? sunPosition.elevation
      : Math.sin((hour - 6) * Math.PI / 12) * 50 * RAD;
    const targetBloom = locked ? 0 : ease((elevation - TWILIGHT_END) / (12 * RAD));
    if (visualBloom === null || reduced) visualBloom = targetBloom;
    else visualBloom += (targetBloom - visualBloom) * (1 - Math.exp(-deltaTime * 1.8));
    const bloom = visualBloom;
    if (reduced) {
      const showingIntro = t < 1.6;
      return { scale: showingIntro ? 0 : 1, b: bloom, intro: showingIntro ? 1 : 0, typed: CONFIG.intro.length };
    }
    const typed = clamp(Math.floor(t / 0.09) + 1, 0, CONFIG.intro.length);
    const intro = 1 - ease((t - 1.5) / 0.45);
    const scale = ease((t - 1.5) / 0.9);
    return { scale, b: bloom, intro, typed };
  }

  /* ───── il girasole: corolla radiale attorno al disco centrale ───── */
  const P = 20;
  const petals = Array.from({ length: P }, (_, i) => {
    const s = i / (P - 1);
    return {
      i, s,
      phi: i * (Math.PI * 2 / P),
      L:  0.76 + 0.14 * s,
      Wd: 0.12 + 0.02 * s,
      r0: 0.18,
      z0: 0.09,
    };
  });

  const MAXN = 220;
  const GX = new Float32Array((MAXN + 1) * (MAXN + 1));
  const GY = new Float32Array((MAXN + 1) * (MAXN + 1));
  const GZ = new Float32Array((MAXN + 1) * (MAXN + 1));
  const RHO = new Float32Array(MAXN + 1), ZZ = new Float32Array(MAXN + 1);
  const LX = -0.55, LY = -0.45, LZ = 0.70;                  // luce da alto-sinistra-davanti
  const LN = Math.hypot(LX, LY, LZ);

  function renderField(time, s, b) {
    ZB.fill(-1e9); PID.fill(-1);
    const Up = U * s;
    const e = clamp(lerp(0.40, 0.88, Math.pow(b, 1.6)), 0.12, 1.40);                     // camera: di lato sul bocciolo, dall'alto sul fiore
    const ce = Math.cos(e), se = Math.sin(e);
    const zc = lerp(0.45, 0.14, Math.pow(b, 1.3));                    // per tenere il centro a schermo
    const az = headAzimuth, ax = -Math.cos(az), ay = Math.sin(az);
    const hc = Math.cos(headTilt), hs = Math.sin(headTilt), hmc = 1 - hc;
    function orientHeadGrid(n) {
      for (let k = 0; k < n; k++) {
        const x = GX[k], y = GY[k], pz = GZ[k] - 0.05, dot = ax * x + ay * y;
        GX[k] = hc * x + hs * ay * pz + ax * dot * hmc;
        GY[k] = hc * y - hs * ax * pz + ay * dot * hmc;
        GZ[k] = 0.05 + hc * pz + hs * (ax * y - ay * x);
      }
    }
    let minC = 1e9, maxC = -1e9, minR = 1e9, maxR = -1e9;

    for (let pi = 0; pi < P; pi++) {
      const pt = petals[pi];
      const p = Math.pow(ease((b - (1 - pt.s) * 0.40) / 0.60), 1.4);        // i petali esterni si aprono per primi
      const reach = pt.L * lerp(0.20, 1, p);
      const nu = clamp(Math.ceil(reach * Up / (cw * 0.62)), 5, MAXN);
      const wc = pt.Wd * lerp(0.32, 1, p);
      const nv = clamp(Math.ceil(2 * wc * Up / (cw * 0.62)), 5, MAXN);
      for (let iu = 0; iu <= nu; iu++) {
        const u = iu / nu;
        RHO[iu] = pt.r0 + reach * u;
        ZZ[iu] = pt.z0 + (1 - p) * 0.46 * u + 0.07 * Math.sin(Math.PI * u) * (0.4 + 0.6 * p);
      }
      const stride = nv + 1;
      for (let iu = 0; iu <= nu; iu++) {
        const u = iu / nu;
        const q = 2 * Math.pow(u, 0.8) - 1;
        const f = Math.pow(Math.max(0, 1 - q * q), 0.5);
        const w = wc * (0.18 + 0.82 * f);
        const r = Math.max(RHO[iu], 0.02);
        for (let iv = 0; iv <= nv; iv++) {
          const v = -1 + 2 * iv / nv;
          const az = pt.phi + v * w / Math.max(r, 0.12);
          const ruf = (p > 0.02 && u > 0.5) ? 0.025 * pt.s * p * u * u * Math.sin(6 * v + pt.i * 1.3) : 0;
          const rr = r + 0.06 * pt.Wd * v * v * u * (0.3 + p);
          const k = iu * stride + iv;
          GX[k] = rr * Math.cos(az); GY[k] = rr * Math.sin(az); GZ[k] = ZZ[iu] + ruf;
        }
      }
      orientHeadGrid((nu + 1) * stride);
      // normali, luce e proiezione
      for (let iu = 0; iu <= nu; iu++) {
        const ua = iu < nu ? iu : iu - 1, ub = ua + 1, u = iu / nu;
        for (let iv = 0; iv <= nv; iv++) {
          const va = iv < nv ? iv : iv - 1, vb = va + 1, k = iu * stride + iv;
          const k00 = ua * stride + va, k10 = ub * stride + va, k01 = ua * stride + vb;
          const ax = GX[k10] - GX[k00], ay = GY[k10] - GY[k00], az2 = GZ[k10] - GZ[k00];
          const bx = GX[k01] - GX[k00], by = GY[k01] - GY[k00], bz = GZ[k01] - GZ[k00];
          let nx = ay * bz - az2 * by, ny = az2 * bx - ax * bz, nz = ax * by - ay * bx;
          const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          const X = GX[k], Y = GY[k], Z = GZ[k];
          const d = -Y * ce + Z * se;                          // profondità verso la camera
          if (nx * 0 + ny * (-ce) + nz * se < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const col = Math.floor((cx + X * Up) / cw);
          const row = Math.floor((cy - (Z * ce + Y * se - zc) * Up) / ch);
          if (col < 1 || col >= cols - 1 || row < 1 || row >= rows - 1) continue;
          const idx = row * cols + col;
          if (d <= ZB[idx]) continue;
          const dif = Math.max(0, (nx * LX + ny * LY + nz * LZ) / LN);
          let v = 0.20 + 0.80 * Math.sqrt(dif);
          v *= 0.40 + 0.60 * ease(u / 0.5);                    // base del petalo in ombra
          v *= lerp(0.72, 1, Math.sqrt(pt.s));                  // il cuore è più scuro
          if (u > 0.86) v += 0.18 * ease((u - 0.86) / 0.1);     // bordo del petalo illuminato
          ZB[idx] = d; PID[idx] = pi; V[idx] = clamp(v); UU[idx] = u; SS[idx] = pt.s;
          TC[idx] = (iv * 0.62) | 0; TR[idx] = (iu * 0.34) | 0;
          if (col < minC) minC = col; if (col > maxC) maxC = col;
          if (row < minR) minR = row; if (row > maxR) maxR = row;
        }
      }
    }

    /* ───── stelo e foglie ───── */
    const STEM_LEN = Math.max(1.1, ((hillSurfaceY(cx) - cy) / U - zc) / ce);
    const stemX = () => 0;
    function plotGrid(nu, nv, pid, shade) {
      const stride = nv + 1;
      if (pid === P + 3) {
        orientHeadGrid((nu + 1) * stride);
      }
      for (let iu = 0; iu <= nu; iu++) {
        const ua = iu < nu ? iu : iu - 1, ub = ua + 1, u = iu / nu;
        for (let iv = 0; iv <= nv; iv++) {
          const va = iv < nv ? iv : iv - 1, vb = va + 1, k = iu * stride + iv;
          const k00 = ua * stride + va, k10 = ub * stride + va, k01 = ua * stride + vb;
          const ax = GX[k10] - GX[k00], ay = GY[k10] - GY[k00], az2 = GZ[k10] - GZ[k00];
          const bx = GX[k01] - GX[k00], by = GY[k01] - GY[k00], bz = GZ[k01] - GZ[k00];
          let nx = ay * bz - az2 * by, ny = az2 * bx - ax * bz, nz = ax * by - ay * bx;
          const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          const X = GX[k], Y = GY[k], Z = GZ[k];
          const d = -Y * ce + Z * se;
          if (ny * (-ce) + nz * se < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const col = Math.floor((cx + X * Up) / cw);
          const row = Math.floor((cy - (Z * ce + Y * se - zc) * Up) / ch);
          if (col < 1 || col >= cols - 1 || row < 1 || row >= rows - 1) continue;
          const idx = row * cols + col;
          if (d <= ZB[idx]) continue;
          const dif = Math.max(0, (nx * LX + ny * LY + nz * LZ) / LN);
          ZB[idx] = d; PID[idx] = pid; V[idx] = clamp(shade(u, iv / nv, dif)); UU[idx] = u; SS[idx] = 2;
          TC[idx] = (iv * 0.62) | 0; TR[idx] = (iu * 0.34) | 0;
          if (col < minC) minC = col; if (col > maxC) maxC = col;
          if (row < minR) minR = row; if (row > maxR) maxR = row;
        }
      }
    }
    {   // stelo: tubo con rigonfiamento (calice) sotto il fiore
      const nu = clamp(Math.ceil(STEM_LEN * Up / (cw * 0.62)), 6, MAXN), nv = 20, stride = nv + 1;
      for (let iu = 0; iu <= nu; iu++) {
        const u = iu / nu, z = 0.05 - (STEM_LEN + 0.05) * u, zd = Math.max(0, -z);
        const r = 0.08 + 0.10 * Math.exp(-zd * 9);
        for (let iv = 0; iv <= nv; iv++) {
          const a = 2 * Math.PI * iv / nv, k = iu * stride + iv;
          GX[k] = stemX(z) + r * Math.cos(a); GY[k] = r * Math.sin(a); GZ[k] = z;
        }
      }
      plotGrid(nu, nv, P, (u, vp, dif) => 0.18 + 0.82 * dif);
    }
    const LPX = new Float32Array(MAXN + 1), LPY = new Float32Array(MAXN + 1), LPZ = new Float32Array(MAXN + 1);
    function leaf(zr, phi, len, wid, tilt0, droop, pid) {
      const nu = clamp(Math.ceil(len * Up / (cw * 0.62)), 6, MAXN);
      const nv = clamp(Math.ceil(2 * wid * Up / (cw * 0.62)), 6, MAXN), stride = nv + 1;
      let px = stemX(zr), py = 0, pz = zr; const ds = len / nu;
      LPX[0] = px; LPY[0] = py; LPZ[0] = pz;
      for (let iu = 1; iu <= nu; iu++) {
        const t = tilt0 - droop * Math.pow((iu - 0.5) / nu, 1.1);
        px += Math.cos(phi) * Math.cos(t) * ds; py += Math.sin(phi) * Math.cos(t) * ds; pz += Math.sin(t) * ds;
        LPX[iu] = px; LPY[iu] = py; LPZ[iu] = pz;
      }
      for (let iu = 0; iu <= nu; iu++) {
        const a = iu / nu, w = wid * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(a, 0.7))), 0.85);
        for (let iv = 0; iv <= nv; iv++) {
          const v = -1 + 2 * iv / nv, lat = v * w, k = iu * stride + iv;
          GX[k] = LPX[iu] - Math.sin(phi) * lat; GY[k] = LPY[iu] + Math.cos(phi) * lat;
          GZ[k] = LPZ[iu] - 0.55 * Math.abs(v) * w;                 // foglia piegata lungo la nervatura
        }
      }
      plotGrid(nu, nv, pid, (u, vp, dif) => (Math.abs(vp - 0.5) < 0.035 ? 0.2 : 0) + 0.16 + 0.84 * dif);
    }
    {   // disco centrale del bocciolo
      const nu = 16, nv = 48, stride = nv + 1;
      for (let iu = 0; iu <= nu; iu++) {
        const u = iu / nu, r = 0.36 * u;
        for (let iv = 0; iv <= nv; iv++) {
          const a = 2 * Math.PI * iv / nv, k = iu * stride + iv;
          GX[k] = r * Math.cos(a); GY[k] = r * Math.sin(a);
          GZ[k] = 0.08 + 0.04 * (1 - u * u) + 0.008 * Math.sin(iv * 2.4 + iu * 1.7);
        }
      }
      plotGrid(nu, nv, P + 3, (u, vp, dif) => 0.12 + 0.55 * dif + 0.08 * Math.sin(vp * 18 + u * 24));
    }
    leaf(-STEM_LEN * 0.68, -0.35, 0.58, 0.18, 0.42, 0.68, P + 1);
    leaf(-STEM_LEN * 0.84, -0.35 + Math.PI, 0.54, 0.16, 0.42, 0.65, P + 2);
    return {
      c0: Math.max(1, minC), c1: Math.min(cols - 2, maxC),
      r0: Math.max(1, minR), r1: Math.min(rows - 2, maxR),
    };
  }

  const ramp1 = '.:-', ramp3 = 'XX%xX';
  const AO = [[-3, 0], [3, 0], [0, -2], [0, 2], [-2, -1], [2, -1], [-2, 1], [2, 1]];
  const NB = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

  function draw(time, st) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    if (st.intro > 0.01) {
      ctx.font = `bold ${Math.max(14, fs * 2)}px ${FONT}`;
      ctx.fillStyle = `rgba(255,225,145,${st.intro})`;
      const blink = Math.floor(time * 2.5) % 2 === 0 || st.typed < CONFIG.intro.length;
      ctx.fillText(CONFIG.intro.slice(0, st.typed) + (blink ? '_' : ' '), cx, cy);
    }
    if (st.scale < 0.015) return;

    if (st.b < 1) drawNightSky(time, st.scale * (1 - st.b));
    if (st.b > 0) {
      drawDaySky(st.scale * st.b);
      drawDayClouds(st.scale * st.b);
      drawSun(st.scale * st.b, st.b);
    }
    drawHill(st.scale);
    const bb = renderField(time, st.scale, st.b);
    const bloomGeometry = getBloomGeometry(st.scale, st.b);
    const ph = CONFIG.phrase, pl = ph.length;
    ctx.font = `bold ${fs}px ${FONT}`;
    if (DBG) {                                                  // vista di debug: celle piene
      for (let r = bb.r0; r <= bb.r1; r++) for (let c = bb.c0; c <= bb.c1; c++) {
        const i = r * cols + c; if (PID[i] < 0) continue;
        ctx.fillStyle = `hsl(${(PID[i] * 47) % 360},60%,${15 + 60 * V[i]}%)`;
        ctx.fillRect(c * cw, r * ch, cw + 0.5, ch + 0.5);
      }
      return;
    }
    for (let r = bb.r0; r <= bb.r1; r++) {
      for (let c = bb.c0; c <= bb.c1; c++) {
        const i = r * cols + c;
        if (PID[i] < 0) continue;
        const cellX = c * cw + cw / 2;
        const cellY = r * ch + ch / 2;
        if (
          st.b > 0.02 && PID[i] === P &&
          Math.abs(cellX - cx) < cw &&
          cellY >= bloomGeometry.centerY - bloomGeometry.innerRadius &&
          cellY <= bloomGeometry.centerY + bloomGeometry.outerRadius
        ) continue;
        const tc = TC[i] + PID[i] * 5, tr = TR[i] + PID[i] * 3;       // il testo segue il petalo mentre ruota
        const h = hash(tc, tr);
        let chr, light, sat, hue = 332;

        // bordo: cella adiacente vuota, oppure appartenente a un petalo più lontano
        let ex = 0, ey = 0, hit = 0, sil = 0;
        for (let n = 0; n < 8; n++) {
          const j = i + NB[n][1] * cols + NB[n][0];
          if (PID[j] < 0) {
            ex += NB[n][0]; ey += NB[n][1] * 1.8; hit++; sil = 1;
          }
          else if (PID[j] !== PID[i] && ZB[i] - ZB[j] > 0.035) { ex += NB[n][0]; ey += NB[n][1] * 1.8; hit++; }
        }
        if (hit > 0 && (hit >= 2 || sil || (ZB[i] - ZB[i + (ex > 0 ? 1 : -1)] > 0.09))) {
          const ax = Math.abs(ex), ay = Math.abs(ey);
          if (ay > ax * 2.2) chr = ey > 0 ? '_' : '-';
          else if (ax > ay * 2.2) chr = '|';
          else chr = ex * ey < 0 ? '/' : '\\';
          light = sil ? 78 : 68 + 12 * V[i]; sat = 100; hue = 356;
          if (PID[i] === P + 3) { hue = 28; sat = 76; light = sil ? 25 : 20 + 10 * V[i]; }
          else if (PID[i] >= P) {
            hue = 126;
            sat = st.b > 0 ? 82 : 62;
            light = st.b > 0 ? (sil ? 64 : 56 + 8 * V[i]) : (sil ? 52 : 46 + 10 * V[i]);
          } else {
            hue = st.b > 0 ? (sil ? 50 : 60) : 48;
            sat = 100;
            light = st.b > 0 ? (sil ? 48 : 60 + 7 * V[i]) : (sil ? 78 : 68 + 12 * V[i]);
          }
        } else {
          // occlusione ambientale: più scuro dove petali più vicini incombono
          let occ = 0;
          if (c > 3 && c < cols - 4 && r > 2 && r < rows - 3) {
            for (let n = 0; n < 8; n++) {
              const j = i + AO[n][1] * cols + AO[n][0];
              if (PID[j] >= 0) occ += clamp((ZB[j] - ZB[i]) / 0.10);
            }
          }
          const v0 = clamp(V[i] * (1 - 0.85 * occ / 4), 0.16, 1);
          const v = clamp((v0 - 0.4) * 1.55 + 0.5, 0.12, 1);   // curva a S: luci più luminose, ombre più profonde
          if (v < 0.15)      chr = h < 0.55 ? ' ' : '.';
          else if (v < 0.30) chr = ramp1[Math.floor(h * 3)];
          else if (v < 0.55) chr = h < 0.3 ? 'o' : (h < 0.45 ? '-' : ph[(tc + tr * 5) % pl]);
          else if (v < 0.78) chr = h < 0.2 ? 'x' : ph[(tc + tr * 5) % pl];
          else               chr = ramp3[Math.floor(h * 5)];
          if (chr === ' ') continue;
          const tone = (PID[i] % 2 ? 6 : -5) + (PID[i] * 7 % 5 - 2);                         // ogni petalo ha un tono leggermente diverso dai vicini
          const rimLight = UU[i] > 0.82 ? (st.b > 0 ? 10 : 12) * clamp((UU[i] - 0.82) / 0.1) : 0;
          light = st.b > 0
            ? clamp(38 + 48 * v + rimLight + tone, 35, 88)
            : PID[i] < P
              ? clamp(30 + 48 * v + rimLight + tone, 30, 78)
              : clamp(18 + 54 * v + rimLight + tone, 20, 82);
          sat = PID[i] < P
            ? (st.b > 0 ? 100 : 90)
            : lerp(45 + 35 * ((r - bb.r0) / Math.max(1, bb.r1 - bb.r0)), 100, st.b);
          hue = st.b > 0
            ? (PID[i] < P ? (PID[i] % 2 ? 46 : 36) : 36 + (PID[i] % 5) * 2)
            : PID[i] < P
              ? 39 + (PID[i] % 4) * 3
              : 38 + (PID[i] % 5) * 3;
          if (PID[i] === P + 3) {
            hue = 27 + (Math.floor(h * 8) % 8);
            sat = 72;
            light = clamp(7 + 34 * v, 7, 42);
          } else if (PID[i] >= P) {
            hue = 126 + (PID[i] % 2) * 6;
            sat = st.b > 0 ? 100 : 66;
            light = st.b > 0 ? clamp(30 + 48 * v, 30, 78) : clamp(24 + 56 * v, 24, 76);
          }
        }
        const g = glyph(chr, Math.round(hue / 2) * 2, Math.round(sat / 6) * 6, Math.round(light / 3) * 3);
        if (PID[i] < P || PID[i] === P + 3) ctx.globalAlpha = 1 - ease(st.b / 0.35);
        else if (PID[i] === P) ctx.globalAlpha = 1 - ease((st.b - 0.4) / 0.3);
        else ctx.globalAlpha = 1;
        ctx.drawImage(g, c * cw - 1, r * ch - 1, gW / dpr, gH / dpr);
        ctx.globalAlpha = 1;
      }
    }
    drawAsciiBloom(st.scale, st.b);
  }

  /* ───── conto alla rovescia opzionale ───── */
  const unlockTs = CONFIG.unlockAt ? new Date(CONFIG.unlockAt).getTime() : null;
  let locked = unlockTs && Date.now() < unlockTs;
  function countdown() {
    const d = unlockTs - Date.now();
    const s = Math.floor(d / 1000);
    const dd = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60;
    return `${dd}g ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  /* ───── loop ───── */
  let t0 = performance.now();
  let last = 0, lastUpd = performance.now();

  window.__state = () => ({
    sunAzimuth: sunPosition && sunPosition.azimuth / RAD,
    sunElevation: sunPosition && sunPosition.elevation / RAD,
    headAzimuth: headAzimuth / RAD,
    headTilt: headTilt / RAD,
  });
  function updateOrientation(now) {
    const dt = Math.min(0.1, (now - lastUpd) / 1000); lastUpd = now;
    if (reduced) {
      if (sunPosition) visualSunPosition = { ...sunPosition };
      headAzimuth = targetHeadAzimuth;
      headTilt = targetHeadTilt;
      return;
    }
    if (sunPosition) {
      if (!visualSunPosition) visualSunPosition = { ...sunPosition };
      else {
        const sunAzimuthDelta = Math.atan2(
          Math.sin(sunPosition.azimuth - visualSunPosition.azimuth),
          Math.cos(sunPosition.azimuth - visualSunPosition.azimuth)
        );
        const response = 1 - Math.exp(-dt * 1.8);
        visualSunPosition.azimuth += sunAzimuthDelta * response;
        visualSunPosition.elevation = lerp(visualSunPosition.elevation, sunPosition.elevation, response);
      }
    }
    const azimuthDelta = Math.atan2(
      Math.sin(targetHeadAzimuth - headAzimuth),
      Math.cos(targetHeadAzimuth - headAzimuth)
    );
    headAzimuth += azimuthDelta * Math.min(1, dt * 1.8);
    headTilt = lerp(headTilt, targetHeadTilt, Math.min(1, dt * 1.8));
  }

  function frame(now) {
    if (now - last > 30) {                                  // ~33 fps bastano e risparmiano batteria
      const deltaTime = Math.min(0.1, (now - last) / 1000);
      last = now;
      updateOrientation(now);
      let t = (now - t0) / 1000;
      if (locked) {
        t = Math.min(t, 2.5);
        if (Date.now() >= unlockTs) {
          locked = false; t0 = now - 2500;
          if (sunStatusText) showSunStatus(sunStatusText);
          else { subEl.textContent = ''; msg.classList.remove('on'); }
        }
        else { subEl.textContent = countdown(); msg.classList.add('on'); }
      }
      const st = timeline(t, deltaTime);
      draw(reduced ? 0 : t, st);
      gctx.clearRect(0, 0, gv.width, gv.height);
      gctx.filter = 'blur(2px) brightness(1.3)';
      gctx.drawImage(cv, 0, 0, gv.width, gv.height);
      gctx.filter = 'none';
    }
    requestAnimationFrame(frame);
  }
  setupTimePreview();
  startSunTracking();
  requestAnimationFrame(frame);

})();
