// Landscape and daily profiles adapted from the supplied architectural power grid simulation.
{
  const study = document.querySelector('#grid-study');
  if (study) initializeGridSimulation(study);
}

function initializeGridSimulation(study) {
  const element = (id) => study.querySelector(`#${id}`);
  const canvas = element('gridCanvas');
  const ctx = canvas.getContext('2d');
  const sparkCanvas = element('sparklineCanvas');
  if (!ctx) return;

  const clockText = element('clockText');
  const timeSlider = element('timeSlider');
  const playPauseBtn = element('playPauseBtn');
  const playIcon = element('playIcon');
  const playText = element('playText');
  const inspector = element('grid-inspector');
  const inspectorTitle = element('inspectorTitle');
  const inspectorSubtitle = element('inspectorSubtitle');
  const inspectorDesc = element('inspectorDesc');
  const inspectorValue = element('inspectorLiveVal');
  const closeInspector = element('closeInspector');
  const callout = element('grid-callout');
  const calloutName = callout.querySelector('strong');
  const calloutValue = callout.querySelector('span');
  const overview = study.querySelector('.grid-overview');
  const generationValue = element('widgetGen');
  const loadValue = element('widgetLoad');
  const frequencyValue = element('widgetFreq');
  const batteryStatusLabel = element('batteryStatus');
  const assetButtons = [...study.querySelectorAll('[data-asset]')];
  const speedButtons = [...study.querySelectorAll('[data-speed]')];
  const assetValues = {
    solar: element('valSolar'),
    wind: element('valWind'),
    hydro: element('valHydro'),
    bess: element('valBess'),
    industrial: element('valInd'),
    residential: element('valRes'),
  };

  const width = canvas.width;
  const height = canvas.height;
  const hitboxes = {};
  const wireSpans = [];
  let simHour = Number(timeSlider.value);
  let isPlaying = false;
  let inView = true;
  let speed = 1;
  let sceneTime = 0;
  let pendingFrame = 0;
  let lastTimestamp = null;
  let selectedAsset = null;
  let hoveredAsset = null;
  let hoverPoint = null;
  let lastReadout = -Infinity;

  // Decorative Atmospheric Elements
  const clouds = [
    { x: 0.14, y: 0.13, scale: 0.95, speed: 0.0022 },
    { x: 0.56, y: 0.10, scale: 1.15, speed: 0.0018 },
    { x: 0.82, y: 0.16, scale: 0.80, speed: 0.0026 }
  ];

  const birds = [
    { x: 0.22, y: 0.19, speed: 0.011, wingPhase: 0.2 },
    { x: 0.24, y: 0.18, speed: 0.011, wingPhase: 1.1 },
    { x: 0.65, y: 0.15, speed: 0.009, wingPhase: 2.3 }
  ];

  // Coastal barrel cargo ship gliding along the right-side town waterfront
  const riverBoat = {
    progress: 0.28,
    speed: 0.016
  };

  // Strolling town pedestrians & passing cyclists along the waterfront promenade
  const streetActors = [
    { type: 'cyclist', x: 0.54, dir: 1, speed: 0.032, phase: 0.3, color: '#2C302E' },
    { type: 'walker', x: 0.72, dir: -1, speed: 0.012, phase: 1.4, hasUmbrella: true, color: '#2B4C7E' },
    { type: 'walker', x: 0.81, dir: -1, speed: 0.010, phase: 2.7, hasUmbrella: false, color: '#C84B31' },
    { type: 'cyclist', x: 0.66, dir: -1, speed: 0.028, phase: 4.1, color: '#2A8C82' }
  ];

  // Wind turbines state (Left Ridge)
  const turbines = [
    { xFrac: 0.055, hubOffsetFrac: 0.165, scale: 0.88, angle: 0.4 },
    { xFrac: 0.115, hubOffsetFrac: 0.195, scale: 1.05, angle: 1.9 },
    { xFrac: 0.175, hubOffsetFrac: 0.155, scale: 0.82, angle: 3.5 }
  ];

  // Star field for deep navy night
  const stars = Array.from({ length: 42 }, (_, i) => ({
    x: ((i * 73) % 100) / 100,
    y: ((i * 37) % 45) / 100 + 0.03,
    r: (i % 3 === 0) ? 1.4 : 0.9,
    twinkleOffset: i * 0.7
  }));

  // Asset Metadata for Inspector Drawer
  const assetMeta = {
    solar: {
      callout: 'Solar farm',
      title: 'Solar Photovoltaic Array',
      subtitle: 'Utility PV plant',
      color: '#9a5812',
      desc: 'Generates zero power at night, ramps smoothly after sunrise (06:00), peaks at solar noon (12:30) to serve daytime industrial load, and tapers off at dusk.',
      getSeries: (h) => getGridMetrics(h).solar,
      maxMW: 320
    },
    wind: {
      callout: 'Wind farm',
      title: 'Coastal Ridge Wind Farm',
      subtitle: 'Onshore turbine array',
      color: '#28766e',
      desc: 'Driven by nocturnal thermal gradients: spins rapidly at night for strong baseload output, slows toward midday calm (never reaching zero), and accelerates again after sunset.',
      getSeries: (h) => getGridMetrics(h).wind,
      maxMW: 260
    },
    hydro: {
      callout: 'Hydroelectric dam',
      title: 'Mountain Gorge Hydroelectric Dam',
      subtitle: 'Arch dam and penstock',
      color: '#3B7EA1',
      desc: 'Nestled high in the eastern mountain gorge, feeding the river valley and delivering steady 24/7 dispatchable baseload over high-voltage mountain transmission towers.',
      getSeries: (h) => getGridMetrics(h).hydro,
      maxMW: 220
    },
    bess: {
      callout: 'Battery storage',
      title: 'Grid-Scale Battery Storage (BESS)',
      subtitle: 'Substation and battery bank',
      color: '#2A8C82',
      desc: 'Charges during the solar peak and overnight, then discharges into the evening and early-morning peaks. Discharging is positive and charging is negative.',
      getSeries: (h) => getGridMetrics(h).batteryPower,
      minMW: -110,
      maxMW: 110
    },
    industrial: {
      callout: 'Industrial load',
      title: 'Heavy Industrial Manufacturing Zone',
      subtitle: 'Daytime manufacturing demand',
      color: '#C84B31',
      desc: 'Operates at low standby overnight, ramps sharply during daytime factory shifts (08:00–18:00), aligning closely with midday solar availability.',
      getSeries: (h) => getGridMetrics(h).industrial,
      maxMW: 380
    },
    residential: {
      callout: 'Residential load',
      title: 'Riverside Townhomes & Promenade',
      subtitle: 'Residential distribution feeder',
      color: '#9a5812',
      desc: 'Exhibits a classic twin-peak curve: a morning surge (06:30–09:30) as households wake, a quiet midday lull, and a strong evening lighting/appliance peak (18:00–23:00) illuminating indoor family life.',
      getSeries: (h) => getGridMetrics(h).residential,
      maxMW: 350
    },
    tower: {
      callout: 'Transmission tower',
      title: 'Transmission Tower',
      subtitle: '500 kV lattice steel pylon',
      color: '#28766e',
      desc: 'Supports the three-phase conductors that link generation and load across the valley.',
      getSeries: (hour) => getGridMetrics(hour).totalGen,
      maxMW: 650
    },
    lines: {
      callout: 'Transmission lines',
      title: 'Transmission Lines',
      subtitle: '500 kV three-phase corridor',
      color: '#3B7EA1',
      desc: 'The corridor connects the hydro and wind generators to the substation and local loads.',
      getSeries: (hour) => getGridMetrics(hour).totalGen,
      maxMW: 650
    },
  };

  // Equal charge and discharge energy over the repeating, lossless example day.
  const batteryWindows = [[10, 16, 75], [17, 22, -100], [22, 29, 50], [30, 33, -100]];

  const generation = dailyTrace('#28766e', (hour) => getGridMetrics(hour).totalGen);
  const load = dailyTrace('#b93120', (hour) => getGridMetrics(hour).totalLoad);
  const frequency = dailyTrace('#305f89', (hour) => frequencyAtBalance(getGridMetrics(hour).netBalance));
  const assetTraces = Object.fromEntries(Object.entries(assetMeta).map(([key, asset]) => {
    return [key, dailyTrace(asset.color, asset.getSeries)];
  }));
  const balanceChart = chartFor(element('balanceChartCanvas'));
  const frequencyChart = chartFor(element('frequencyChartCanvas'));
  const inspectorChart = chartFor(sparkCanvas);
  const assetCharts = [...study.querySelectorAll('[data-trend]')].map((surface) => {
    return { asset: surface.dataset.trend, chart: chartFor(surface) };
  });

  function gaussian(x, mean, sigma) {
    const d = (x - mean) / sigma;
    return Math.exp(-0.5 * d * d);
  }

  function batteryAt(hour) {
    const h = hour < 10 ? hour + 24 : hour;
    let power = 0;
    let energy = 140;
    for (const [start, end, peak] of batteryWindows) {
      const duration = end - start;
      const elapsed = Math.max(0, Math.min(duration, h - start));
      const phase = Math.PI * elapsed / duration;
      power += peak * Math.sin(phase) ** 2;
      energy += peak * (elapsed / 2 - duration * Math.sin(2 * phase) / (4 * Math.PI));
    }
    return { batteryPower: Math.round(-power), batteryCharge: energy / 400 };
  }

  function getGridMetrics(hour) {
    const h = ((hour % 24) + 24) % 24;

    // Solar: 0 at night, smooth bell curve peaking at 12:30
    let solarFactor = 0;
    if (h > 5.2 && h < 19.3) {
      solarFactor = Math.sin(((h - 5.2) / 14.1) * Math.PI);
      solarFactor = Math.pow(Math.max(0, solarFactor), 1.25);
    }
    const solar = Math.round(solarFactor * 310);

    // Wind: High at night, decreases toward noon, never zero (min ~18%), rises after sundown
    const noonDip = -Math.cos(((h - 12.5) / 24) * Math.PI * 2); // -1 at 12:30, +1 at 00:30
    const windFactor = 0.56 + 0.38 * noonDip; // ranges ~0.18 at noon to ~0.94 at night
    const wind = Math.round(windFactor * 245);

    // Hydro: Steady baseload 24/7 with slight governor ripple
    const hydro = Math.round(180 + Math.sin((h / 24) * Math.PI * 4) * 6);

    // Industrial Load: High during daytime work hours (08:00 - 18:00), low overnight
    const dayShift = 1 / (1 + Math.exp(-(h - 7.2) * 1.4)) - 1 / (1 + Math.exp(-(h - 18.2) * 1.3));
    const industrial = Math.round(105 + Math.max(0, dayShift) * 265);

    // Residential Load: Morning peak (~07:45) + Strong Evening peak (~20:15)
    const morningPeak = gaussian(h, 7.8, 1.35) * 145;
    const eveningPeak = (gaussian(h, 20.2, 1.9) + gaussian(h - 24, 20.2, 1.9) + gaussian(h + 24, 20.2, 1.9)) * 215;
    const residential = Math.round(80 + morningPeak + eveningPeak);

    const totalGen = solar + wind + hydro;
    const totalLoad = industrial + residential;
    const battery = batteryAt(h);
    const netBalance = totalGen - totalLoad + battery.batteryPower;

    const resActivity = Math.min(1, Math.max(0, (morningPeak * 0.8 + eveningPeak * 1.05) / 215));

    return {
      solar,
      solarFactor,
      wind,
      windFactor,
      hydro,
      industrial,
      residential,
      resActivity,
      totalGen,
      totalLoad,
      netBalance,
      ...battery
    };
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpColor(hexA, hexB, t) {
    const a = parseInt(hexA.slice(1), 16);
    const b = parseInt(hexB.slice(1), 16);
    const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
    const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
    const bl = Math.round(lerp(a & 255, b & 255, t));
    return `#${((r << 16) | (g << 8) | bl).toString(16).padStart(6, '0')}`;
  }

  function rgbaFromHex(hex, alpha) {
    const a = parseInt(hex.slice(1), 16);
    const r = (a >> 16) & 255;
    const g = (a >> 8) & 255;
    const b = a & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function luminance(hex) {
    const rgb = parseInt(hex.slice(1), 16);
    const linear = (channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear((rgb >> 16) & 255)
      + 0.7152 * linear((rgb >> 8) & 255)
      + 0.0722 * linear(rgb & 255);
  }

  function getScenePalette(hour) {
    const h = ((hour % 24) + 24) % 24;
    let night = 0;
    let warmTint = 0;

    if (h < 5.0 || h >= 20.0) {
      night = 1;
    } else if (h >= 5.0 && h < 7.2) {
      const t = (h - 5.0) / 2.2;
      night = 1 - t;
      warmTint = Math.sin(t * Math.PI) * 0.85;
    } else if (h >= 7.2 && h < 17.0) {
      night = 0;
    } else if (h >= 17.0 && h < 20.0) {
      const t = (h - 17.0) / 3.0;
      night = t;
      warmTint = Math.sin(t * Math.PI) * 0.95;
    }

    let skyTop = lerpColor('#F7F5EE', '#091122', night);
    let skyBottom = lerpColor('#EFECE1', '#13213C', night);

    if (warmTint > 0.01) {
      skyBottom = lerpColor(skyBottom, '#F0B67F', warmTint * 0.55);
      skyTop = lerpColor(skyTop, '#D99B78', warmTint * 0.25);
    }

    return {
      night,
      warmTint,
      skyTop,
      skyBottom,
      ink: lerpColor('#2D312E', '#D8E2F0', night),
      inkMuted: lerpColor('#7A7E78', '#6B7E9E', night),
      hillFar: lerpColor('#E7E4D8', '#101B33', night),
      hillMid: lerpColor('#DDD9CB', '#152442', night),
      paperFill: lerpColor('#F9F8F3', '#121E36', night),
      groundFill: lerpColor('#F4F2EA', '#0E182B', night),
      riverFill: lerpColor('#DDE4E3', '#0D1B30', night),
      riverEdge: lerpColor('#C8D1CF', '#1D3354', night),
      panelFill: lerpColor('#2B4C7E', '#13233F', night),
      windowGlow: lerpColor('#E8E4D8', '#F6C25B', Math.max(night, 0.15))
    };
  }

  function getLeftHillY(x, groundY) {
    const w = width;
    const h = height;
    const p0 = { x: -20, y: groundY - h * 0.12 };
    const p1 = { x: w * 0.12, y: groundY - h * 0.15 };
    const p2 = { x: w * 0.27, y: groundY - h * 0.03 };
    const p3 = { x: w * 0.36, y: groundY };

    if (x <= p0.x) return p0.y;
    if (x >= p3.x) return p3.y;

    let lo = 0;
    let hi = 1;
    for (let iter = 0; iter < 18; iter++) {
      const mid = (lo + hi) * 0.5;
      const u = 1 - mid;
      const bx = u * u * u * p0.x + 3 * u * u * mid * p1.x + 3 * u * mid * mid * p2.x + mid * mid * mid * p3.x;
      if (bx < x) lo = mid;
      else hi = mid;
    }
    const t = (lo + hi) * 0.5;
    const u = 1 - t;
    return u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
  }

  function resizeDrawing(surface, context, logicalWidth, logicalHeight) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetWidth = Math.round(surface.clientWidth * dpr);
    const targetHeight = Math.round(surface.clientHeight * dpr);
    if (!targetWidth || !targetHeight) return;
    if (surface.width !== targetWidth || surface.height !== targetHeight) {
      surface.width = targetWidth;
      surface.height = targetHeight;
    }
    context.setTransform(targetWidth / logicalWidth, 0, 0, targetHeight / logicalHeight, 0, 0);
  }

  function requestDraw() {
    if (!pendingFrame) pendingFrame = requestAnimationFrame(animate);
  }

  function writeText(target, text) {
    if (target.textContent !== text) target.textContent = text;
  }

  function chartFor(surface) {
    return { surface, context: surface.getContext('2d') };
  }

  function frequencyAtBalance(balance) {
    return 60 + balance / 600 * 0.04;
  }

  function dailyTrace(color, valueAt) {
    return { color, valueAt, samples: Array.from({ length: 49 }, (_, index) => valueAt(index / 2)) };
  }

  function drawTrend({ surface, context }, traces, minimum, maximum, baseline = minimum, theme) {
    const w = surface.clientWidth;
    const h = surface.clientHeight;
    if (!context || !w || !h) return;
    resizeDrawing(surface, context, w, h);
    context.clearRect(0, 0, w, h);
    const yAt = (value) => h - 3 - ((value - minimum) / (maximum - minimum)) * (h - 6);
    const currentX = Math.max(2.5, Math.min(w - 2.5, simHour / 24 * w));
    context.strokeStyle = theme?.rule ?? '#c9c5b6';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, yAt(baseline));
    context.lineTo(w, yAt(baseline));
    context.stroke();
    for (const [index, trace] of traces.entries()) {
      const color = theme?.lines[index] ?? trace.color;
      context.strokeStyle = color;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(0, yAt(trace.samples[0]));
      for (let i = 1; i < trace.samples.length; i += 1) {
        const x = i * w / (trace.samples.length - 1);
        const y = yAt(trace.samples[i]);
        if (trace.skipZero && trace.samples[i - 1] === 0 && trace.samples[i] === 0) {
          context.moveTo(x, y);
        } else {
          context.lineTo(x, y);
        }
      }
      context.stroke();
      const currentValue = trace.valueAt(simHour);
      if (trace.skipZero && currentValue === 0) continue;
      context.fillStyle = color;
      context.beginPath();
      context.arc(currentX, yAt(currentValue), 2.4, 0, Math.PI * 2);
      context.fill();
    }
  }

  function batteryColor(power) {
    return power > 0 ? '#237047' : power < 0 ? '#b93120' : '#55564e';
  }

  function batteryStatus(power) {
    return power > 0 ? 'Discharging' : power < 0 ? 'Charging' : 'Idle';
  }

  function assetReading(key, metrics) {
    if (key === 'bess') return `${metrics.batteryPower > 0 ? '+' : ''}${metrics.batteryPower} MW`;
    if (key === 'tower' || key === 'lines') return '500 kV';
    return `${metrics[key]} MW`;
  }

  function drawAssetTrend(chart, key) {
    const asset = assetMeta[key];
    const trace = assetTraces[key];
    if (key === 'bess') {
      drawTrend(chart, [-1, 1].map((sign) => {
        const onSide = (value) => Math.sign(value) === sign ? value : 0;
        return { color: batteryColor(sign), samples: trace.samples.map(onSide),
          valueAt: (hour) => onSide(trace.valueAt(hour)), skipZero: true };
      }), asset.minMW, asset.maxMW, 0);
    } else {
      drawTrend(chart, [trace], 0, asset.maxMW, 0);
    }
  }

  function drawOverview(palette) {
    const background = lerpColor(lerpColor('#F5F2E8', '#172740', palette.night), '#F0B67F', palette.warmTint * 0.25);
    const dark = luminance(background) < 0.18;
    const generationColor = dark ? '#9be5d3' : '#174f49';
    const loadColor = dark ? '#ffc1ad' : '#84261b';
    const frequencyColor = dark ? '#add4ff' : '#233f61';
    const rule = lerpColor('#c9c5b6', '#445774', palette.night);

    overview.style.setProperty('--overview-background', background);
    overview.style.setProperty('--overview-ink', dark ? '#ffffff' : '#080a09');
    overview.style.setProperty('--overview-rule', rule);
    overview.style.setProperty('--generation-key', generationColor);
    overview.style.setProperty('--load-key', loadColor);
    drawTrend(balanceChart, [generation, load], 0, 650, 0, { rule, lines: [generationColor, loadColor] });
    drawTrend(frequencyChart, [frequency], 59.97, 60.03, 60, { rule, lines: [frequencyColor] });
  }

  function updateReadouts(metrics) {
    const minutes = Math.floor(simHour * 60 + 0.000001);
    const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    writeText(clockText, time);
    if (timeSlider.getAttribute('aria-valuetext') !== time) timeSlider.setAttribute('aria-valuetext', time);
    writeText(generationValue, `${metrics.totalGen} MW`);
    writeText(loadValue, `${metrics.totalLoad} MW`);
    writeText(frequencyValue, `${frequencyAtBalance(metrics.netBalance).toFixed(2)} Hz`);
    const battery = assetValues.bess;
    battery.closest('button').style.setProperty('--asset-color', batteryColor(metrics.batteryPower));
    battery.style.color = batteryColor(metrics.batteryPower);
    writeText(batteryStatusLabel, batteryStatus(metrics.batteryPower));
    for (const [asset, value] of Object.entries(assetValues)) {
      writeText(value, assetReading(asset, metrics));
      if (asset !== 'bess') value.toggleAttribute('data-nonzero', metrics[asset] !== 0);
    }
    for (const { asset, chart } of assetCharts) drawAssetTrend(chart, asset);

    if (selectedAsset) {
      const balance = metrics.batteryPower;
      let reading = assetReading(selectedAsset, metrics);
      if (selectedAsset === 'bess') {
        inspectorValue.style.color = batteryColor(balance);
        reading = `${batteryStatus(balance)} · ${Math.abs(balance)} MW`;
      } else if (selectedAsset === 'tower' || selectedAsset === 'lines') {
        reading = `System generation · ${metrics.totalGen} MW`;
      }
      if (selectedAsset !== 'bess') inspectorValue.style.removeProperty('color');
      writeText(inspectorValue, reading);
      drawAssetTrend(inspectorChart, selectedAsset);
    }
  }

  function updateCallout(metrics) {
    callout.hidden = !hoveredAsset || !hoverPoint;
    if (callout.hidden) return;
    const { x, y } = hoverPoint;
    writeText(calloutName, assetMeta[hoveredAsset].callout);
    writeText(calloutValue, assetReading(hoveredAsset, metrics));
    calloutValue.style.color = hoveredAsset === 'bess' ? batteryColor(metrics.batteryPower) : '';
    const halfTag = callout.offsetWidth / 2 + 5;
    const left = Math.max(halfTag, Math.min(canvas.clientWidth - halfTag, x / width * canvas.clientWidth));
    const top = Math.max(callout.offsetHeight + 6, y / height * canvas.clientHeight - 12);
    callout.style.left = `${left}px`;
    callout.style.top = `${top}px`;
  }

  function drawSkyAndCelestial(hour, palette) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height * 0.78);
    skyGrad.addColorStop(0, palette.skyTop);
    skyGrad.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    if (palette.night > 0.15) {
      const now = (sceneTime * 1000) * 0.002;
      stars.forEach((st) => {
        const alpha = palette.night * (0.35 + 0.55 * Math.sin(now + st.twinkleOffset));
        ctx.fillStyle = `rgba(235, 242, 255, ${Math.max(0, alpha)})`;
        ctx.beginPath();
        ctx.arc(st.x * width, st.y * height, st.r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    const h = ((hour % 24) + 24) % 24;
    if (h >= 5.2 && h <= 19.3) {
      const sunProgress = (h - 5.2) / 14.1;
      const sunX = width * (0.14 + sunProgress * 0.72);
      const sunY = height * (0.46 - Math.sin(sunProgress * Math.PI) * 0.30);
      const sunR = Math.min(width, height) * 0.032;

      const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 4.2);
      halo.addColorStop(0, 'rgba(246, 208, 130, 0.35)');
      halo.addColorStop(1, 'rgba(246, 208, 130, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR * 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FDF3D7';
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      const moonPhase = h >= 19.3 ? (h - 19.3) / 9.9 : (h + 4.7) / 9.9;
      const moonX = width * (0.18 + moonPhase * 0.64);
      const moonY = height * (0.40 - Math.sin(moonPhase * Math.PI) * 0.24);
      const moonR = Math.min(width, height) * 0.024;

      ctx.fillStyle = '#F4F1DE';
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = palette.skyTop;
      ctx.beginPath();
      ctx.arc(moonX + moonR * 0.42, moonY - moonR * 0.18, moonR * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = palette.inkMuted;
    ctx.lineWidth = 0.9;
    clouds.forEach((c) => {
      const cx = c.x * width;
      const cy = c.y * height;
      const s = c.scale * Math.min(width / 1100, 1.15);

      ctx.beginPath();
      ctx.moveTo(cx - 55 * s, cy);
      ctx.lineTo(cx + 45 * s, cy);
      ctx.arc(cx + 45 * s, cy - 4 * s, 4 * s, Math.PI * 0.5, -Math.PI * 0.85, true);

      ctx.moveTo(cx - 32 * s, cy + 7 * s);
      ctx.lineTo(cx + 62 * s, cy + 7 * s);
      ctx.arc(cx + 62 * s, cy + 3.5 * s, 3.5 * s, Math.PI * 0.5, -Math.PI * 0.8, true);

      ctx.moveTo(cx - 18 * s, cy + 14 * s);
      ctx.lineTo(cx + 28 * s, cy + 14 * s);
      ctx.stroke();
    });

    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.1;
    birds.forEach((b) => {
      const bx = b.x * width;
      const by = b.y * height;
      const flap = Math.sin(b.wingPhase) * 3.5;
      ctx.beginPath();
      ctx.moveTo(bx - 5, by - flap);
      ctx.quadraticCurveTo(bx - 2, by - 3, bx, by);
      ctx.quadraticCurveTo(bx + 2, by - 3, bx + 5, by - flap);
      ctx.stroke();
    });
  }

  function drawMountainsAndDam(palette, groundY) {
    const isHighlighted = hoveredAsset === 'hydro' || selectedAsset === 'hydro';

    // 1. Distant Left & Central Rolling Hills
    ctx.fillStyle = palette.hillFar;
    ctx.strokeStyle = palette.inkMuted;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(0, groundY - height * 0.16);
    ctx.quadraticCurveTo(width * 0.16, groundY - height * 0.25, width * 0.34, groundY - height * 0.13);
    ctx.quadraticCurveTo(width * 0.52, groundY - height * 0.21, width * 0.68, groundY - height * 0.12);
    ctx.lineTo(width * 0.68, groundY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle distant foliage tufts on central-left rolling hills
    ctx.save();
    ctx.strokeStyle = palette.inkMuted;
    ctx.lineWidth = 0.7;
    ctx.globalAlpha = 0.42;
    const farClusters = [
      { x: width * 0.15, y: groundY - height * 0.185, s: 0.9 },
      { x: width * 0.21, y: groundY - height * 0.165, s: 0.8 },
      { x: width * 0.47, y: groundY - height * 0.155, s: 0.9 },
      { x: width * 0.54, y: groundY - height * 0.145, s: 0.85 }
    ];
    farClusters.forEach((cl) => {
      ctx.beginPath();
      ctx.arc(cl.x - 6 * cl.s, cl.y, 4.5 * cl.s, Math.PI, 0);
      ctx.arc(cl.x, cl.y - 2 * cl.s, 5.5 * cl.s, Math.PI, 0);
      ctx.arc(cl.x + 6 * cl.s, cl.y, 4.5 * cl.s, Math.PI, 0);
      ctx.stroke();
    });
    ctx.restore();

    // 2. Towering Distant Mountain Range on the Far Right
    const mtnLeftPeakX = width * 0.77;
    const mtnLeftPeakY = groundY - height * 0.36;
    const mtnGorgeX = width * 0.86;
    const mtnGorgeY = groundY - height * 0.23;
    const mtnRightPeakX = width * 0.96;
    const mtnRightPeakY = groundY - height * 0.34;

    ctx.fillStyle = palette.hillFar;
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(width * 0.61, groundY);
    ctx.quadraticCurveTo(width * 0.70, groundY - height * 0.22, mtnLeftPeakX, mtnLeftPeakY);
    ctx.quadraticCurveTo(width * 0.82, groundY - height * 0.28, mtnGorgeX, mtnGorgeY);
    ctx.quadraticCurveTo(width * 0.91, groundY - height * 0.29, mtnRightPeakX, mtnRightPeakY);
    ctx.lineTo(width + 10, groundY - height * 0.26);
    ctx.lineTo(width + 10, groundY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Mountain ridge ink contour lines
    ctx.strokeStyle = palette.inkMuted;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(mtnLeftPeakX, mtnLeftPeakY);
    ctx.quadraticCurveTo(width * 0.75, groundY - height * 0.24, width * 0.71, groundY - height * 0.14);
    ctx.moveTo(mtnRightPeakX, mtnRightPeakY);
    ctx.quadraticCurveTo(width * 0.93, groundY - height * 0.22, width * 0.90, groundY - height * 0.12);
    ctx.stroke();

    // Subtle mountain slope greenery (light tree-crown arcs and pine strokes)
    ctx.save();
    ctx.strokeStyle = palette.inkMuted;
    ctx.lineWidth = 0.75;
    ctx.globalAlpha = 0.45;
    const mtnTrees = [
      { x: width * 0.73, y: groundY - height * 0.22, s: 0.95 },
      { x: width * 0.75, y: groundY - height * 0.25, s: 0.85 },
      { x: width * 0.71, y: groundY - height * 0.17, s: 1.0 },
      { x: width * 0.79, y: groundY - height * 0.26, s: 0.8 },
      { x: width * 0.93, y: groundY - height * 0.23, s: 0.9 },
      { x: width * 0.95, y: groundY - height * 0.19, s: 1.0 },
      { x: width * 0.91, y: groundY - height * 0.15, s: 0.85 }
    ];
    mtnTrees.forEach((tr) => {
      ctx.beginPath();
      ctx.arc(tr.x - 5 * tr.s, tr.y, 4.2 * tr.s, Math.PI, 0);
      ctx.arc(tr.x, tr.y - 2.2 * tr.s, 5.2 * tr.s, Math.PI, 0);
      ctx.arc(tr.x + 5 * tr.s, tr.y, 4.2 * tr.s, Math.PI, 0);
      ctx.stroke();
    });
    ctx.restore();

    // 3. Distant Hydroelectric Dam wedged inside the Mountain Gorge
    const damCenterX = width * 0.862;
    const damTopY = groundY - height * 0.225;
    const damW = Math.max(46, width * 0.044);
    const damH = height * 0.072;

    hitboxes.hydro = {
      x: damCenterX - damW * 0.75,
      y: damTopY - 18,
      w: damW * 1.5,
      h: damH + 26
    };

    ctx.save();
    ctx.strokeStyle = isHighlighted ? '#3B7EA1' : palette.ink;
    ctx.fillStyle = palette.paperFill;
    ctx.lineWidth = isHighlighted ? 1.4 : 0.95;

    // Reservoir water peeking above dam crest
    ctx.fillStyle = palette.riverFill;
    ctx.beginPath();
    ctx.moveTo(damCenterX - damW * 0.48, damTopY);
    ctx.lineTo(damCenterX + damW * 0.48, damTopY);
    ctx.lineTo(damCenterX + damW * 0.36, damTopY - 5);
    ctx.lineTo(damCenterX - damW * 0.36, damTopY - 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Curved concrete arch dam wall
    ctx.fillStyle = palette.paperFill;
    ctx.beginPath();
    ctx.moveTo(damCenterX - damW * 0.56, damTopY);
    ctx.quadraticCurveTo(damCenterX, damTopY + 4, damCenterX + damW * 0.56, damTopY);
    ctx.lineTo(damCenterX + damW * 0.36, damTopY + damH);
    ctx.lineTo(damCenterX - damW * 0.36, damTopY + damH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crest road & spillway piers
    ctx.beginPath();
    ctx.moveTo(damCenterX - damW * 0.58, damTopY - 2);
    ctx.lineTo(damCenterX + damW * 0.58, damTopY - 2);
    for (let g = -1; g <= 1; g++) {
      const gx = damCenterX + g * (damW * 0.18);
      ctx.moveTo(gx, damTopY + 2);
      ctx.lineTo(gx, damTopY + damH * 0.78);
    }
    ctx.stroke();

    // Active waterfall / tailrace discharge foaming down from the dam
    const pulse = Math.sin((sceneTime * 1000) * 0.006) * 1.2;
    ctx.strokeStyle = isHighlighted ? '#3B7EA1' : palette.inkMuted;
    ctx.lineWidth = 0.85;
    for (let s = -1; s <= 1; s++) {
      const sx = damCenterX + s * (damW * 0.11);
      ctx.beginPath();
      ctx.moveTo(sx, damTopY + damH * 0.45);
      ctx.lineTo(sx + s * 1.5, damTopY + damH + 4 + pulse);
      ctx.stroke();
    }

    // Dam Switchyard Gantry on the crest
    const gantryX = damCenterX - damW * 0.32;
    const gantryTopY = damTopY - 12;
    ctx.strokeStyle = isHighlighted ? '#3B7EA1' : palette.ink;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(gantryX - 4, damTopY);
    ctx.lineTo(gantryX - 4, gantryTopY);
    ctx.lineTo(gantryX + 4, gantryTopY);
    ctx.lineTo(gantryX + 4, damTopY);
    ctx.stroke();

    ctx.restore();

    // 4. Foreground Mountain Foothill & Left Wind Ridge
    ctx.fillStyle = palette.hillMid;
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 0.95;

    // Left hillside (Wind farm ridge)
    ctx.beginPath();
    ctx.moveTo(-20, groundY);
    ctx.lineTo(-20, groundY - height * 0.12);
    ctx.bezierCurveTo(width * 0.12, groundY - height * 0.15, width * 0.27, groundY - height * 0.03, width * 0.36, groundY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right mountain foothill flanking the gorge river exit
    ctx.beginPath();
    ctx.moveTo(width * 0.88, groundY);
    ctx.quadraticCurveTo(width * 0.94, groundY - height * 0.14, width + 15, groundY - height * 0.17);
    ctx.lineTo(width + 15, groundY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle foothill greenery tufts on left wind ridge and right mountain foot
    ctx.save();
    ctx.strokeStyle = palette.inkMuted;
    ctx.lineWidth = 0.8;
    ctx.globalAlpha = 0.5;
    const hillTufts = [
      { x: width * 0.03, y: getLeftHillY(width * 0.03, groundY) + 12 },
      { x: width * 0.085, y: getLeftHillY(width * 0.085, groundY) + 10 },
      { x: width * 0.145, y: getLeftHillY(width * 0.145, groundY) + 14 },
      { x: width * 0.22, y: getLeftHillY(width * 0.22, groundY) + 8 },
      { x: width * 0.93, y: groundY - height * 0.09 },
      { x: width * 0.97, y: groundY - height * 0.12 }
    ];
    hillTufts.forEach((tf) => {
      ctx.beginPath();
      ctx.arc(tf.x - 4, tf.y, 3.2, Math.PI, 0);
      ctx.arc(tf.x, tf.y - 1.5, 4.0, Math.PI, 0);
      ctx.arc(tf.x + 4, tf.y, 3.2, Math.PI, 0);
      ctx.stroke();
    });
    ctx.restore();

    return {
      damOutflowX: damCenterX,
      damOutflowY: damTopY + damH,
      switchyard: { x: gantryX, y: gantryTopY }
    };
  }

  function drawWindFarm(palette, metrics, groundY) {
    const isHighlighted = hoveredAsset === 'wind' || selectedAsset === 'wind';
    hitboxes.wind = {
      x: width * 0.02,
      y: groundY - height * 0.36,
      w: width * 0.21,
      h: height * 0.36
    };

    ctx.save();
    ctx.strokeStyle = isHighlighted ? '#2A8C82' : palette.ink;
    ctx.fillStyle = palette.paperFill;
    ctx.lineWidth = isHighlighted ? 1.4 : 0.95;

    turbines.forEach((t) => {
      const baseX = t.xFrac * width;
      const baseY = getLeftHillY(baseX, groundY) + 2;
      const towerH = height * t.hubOffsetFrac;
      const hubY = baseY - towerH;
      const bladeLen = Math.min(width, height) * 0.082 * t.scale;

      // Concrete foundation plinth anchored firmly into the hillside terrain
      const plinthW = 9 * t.scale;
      const plinthH = 4 * t.scale;
      ctx.fillStyle = palette.paperFill;
      ctx.fillRect(baseX - plinthW * 0.5, baseY - plinthH + 1, plinthW, plinthH + 2);
      ctx.strokeRect(baseX - plinthW * 0.5, baseY - plinthH + 1, plinthW, plinthH + 2);

      // Tapered tubular mast rising from the plinth
      ctx.beginPath();
      ctx.moveTo(baseX - 3.2 * t.scale, baseY - plinthH + 1);
      ctx.lineTo(baseX - 1.3 * t.scale, hubY);
      ctx.lineTo(baseX + 1.3 * t.scale, hubY);
      ctx.lineTo(baseX + 3.2 * t.scale, baseY - plinthH + 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Nacelle housing
      ctx.fillRect(baseX - 4 * t.scale, hubY - 2.5 * t.scale, 9 * t.scale, 5 * t.scale);
      ctx.strokeRect(baseX - 4 * t.scale, hubY - 2.5 * t.scale, 9 * t.scale, 5 * t.scale);

      // 3 Aerodynamic Blades
      for (let b = 0; b < 3; b++) {
        const a = t.angle + (b * Math.PI * 2) / 3;
        const tipX = baseX + Math.cos(a) * bladeLen;
        const tipY = hubY + Math.sin(a) * bladeLen;
        const perpX = -Math.sin(a) * 2.2 * t.scale;
        const perpY = Math.cos(a) * 2.2 * t.scale;

        ctx.beginPath();
        ctx.moveTo(baseX, hubY);
        ctx.lineTo(baseX + Math.cos(a) * bladeLen * 0.25 + perpX, hubY + Math.sin(a) * bladeLen * 0.25 + perpY);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(baseX + Math.cos(a) * bladeLen * 0.25 - perpX * 0.5, hubY + Math.sin(a) * bladeLen * 0.25 - perpY * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Rotor hub cap
      ctx.beginPath();
      ctx.arc(baseX, hubY, 2.4 * t.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Red aviation obstruction beacon on top of nacelle at dusk/night
      if (palette.night > 0.25) {
        const blink = 0.35 + 0.65 * Math.max(0, Math.sin((sceneTime * 1000) * 0.0045 + t.angle));
        ctx.fillStyle = `rgba(225, 65, 50, ${palette.night * blink})`;
        ctx.beginPath();
        ctx.arc(baseX - 1.5 * t.scale, hubY - 3.6 * t.scale, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.paperFill;
      }
    });

    // Wind Farm Collector Switchhouse grounded on the hillside ridge
    const collX = width * 0.205;
    const collBaseY = getLeftHillY(collX, groundY) + 2;
    const collW = 18;
    const collH = 12;

    ctx.fillStyle = palette.paperFill;
    ctx.fillRect(collX - collW * 0.5, collBaseY - collH, collW, collH);
    ctx.strokeRect(collX - collW * 0.5, collBaseY - collH, collW, collH);

    // Collector roof terminal bushing
    const collTopY = collBaseY - collH - 6;
    ctx.beginPath();
    ctx.moveTo(collX, collBaseY - collH);
    ctx.lineTo(collX, collTopY);
    ctx.moveTo(collX - 3, collTopY + 2);
    ctx.lineTo(collX + 3, collTopY + 2);
    ctx.stroke();

    // Underground-to-switchhouse collector trace connecting turbine bases
    ctx.save();
    ctx.strokeStyle = isHighlighted ? '#2A8C82' : palette.inkMuted;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    turbines.forEach((t, idx) => {
      const bx = t.xFrac * width;
      const by = getLeftHillY(bx, groundY) + 3;
      if (idx === 0) ctx.moveTo(bx, by);
      else ctx.lineTo(bx, by);
    });
    ctx.lineTo(collX, collBaseY + 1);
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    return {
      collectorTop: { x: collX, y: collTopY }
    };
  }

  function drawSolarFarm(palette, metrics, groundY) {
    const isHighlighted = hoveredAsset === 'solar' || selectedAsset === 'solar';
    const startX = width * 0.215;
    const areaW = width * 0.165;
    const solarActive = metrics.solarFactor;

    hitboxes.solar = {
      x: startX - 6,
      y: groundY - 46,
      w: areaW + 12,
      h: 48
    };

    ctx.save();

    // Soft diagonal sunbeams illuminating the solar field when sun is up
    if (solarActive > 0.05) {
      const beamGrad = ctx.createLinearGradient(startX + areaW * 0.2, groundY - 85, startX + areaW * 0.6, groundY);
      beamGrad.addColorStop(0, `rgba(246, 200, 100, ${0.18 * solarActive})`);
      beamGrad.addColorStop(1, 'rgba(246, 200, 100, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(startX + 10, groundY - 82);
      ctx.lineTo(startX + areaW + 15, groundY - 82);
      ctx.lineTo(startX + areaW - 5, groundY);
      ctx.lineTo(startX - 10, groundY);
      ctx.closePath();
      ctx.fill();
    }

    ctx.strokeStyle = isHighlighted ? '#E59A2E' : palette.ink;
    ctx.lineWidth = isHighlighted ? 1.35 : 0.9;

    const rows = 2;
    const cols = 4;
    const gapX = areaW / cols;
    const now = (sceneTime * 1000) * 0.0025;

    for (let r = 0; r < rows; r++) {
      const rowY = groundY - 5 - r * 15;
      const panelW = gapX * 0.80;
      const panelH = 10.5;

      for (let c = 0; c < cols; c++) {
        const px = startX + c * gapX + (r * 3);

        // Support legs
        ctx.beginPath();
        ctx.moveTo(px + 3, rowY);
        ctx.lineTo(px + 3, rowY + 4);
        ctx.moveTo(px + panelW - 3, rowY);
        ctx.lineTo(px + panelW - 3, rowY + 4);
        ctx.stroke();

        // Tilted PV module
        const fillCol = solarActive > 0.06
          ? lerpColor(palette.panelFill, '#D9822B', solarActive * 0.65)
          : palette.panelFill;

        ctx.fillStyle = fillCol;
        ctx.beginPath();
        ctx.moveTo(px, rowY);
        ctx.lineTo(px + panelW, rowY);
        ctx.lineTo(px + panelW + 4.5, rowY - panelH);
        ctx.lineTo(px + 4.5, rowY - panelH);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // PV cell grid lines
        ctx.save();
        ctx.strokeStyle = solarActive > 0.1
          ? `rgba(255, 243, 210, ${0.35 + solarActive * 0.5})`
          : 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(px + panelW * 0.5, rowY);
        ctx.lineTo(px + panelW * 0.5 + 4.5, rowY - panelH);
        ctx.moveTo(px + 2.2, rowY - panelH * 0.5);
        ctx.lineTo(px + panelW + 2.2, rowY - panelH * 0.5);
        ctx.stroke();
        ctx.restore();

        // Animated sunlight glint sweeping across active solar cells
        if (solarActive > 0.12) {
          const glintPhase = (now + c * 0.45 + r * 0.3) % 2.4;
          if (glintPhase < 1.0) {
            const gx = px + 2 + glintPhase * (panelW - 2);
            const gy = rowY - glintPhase * (panelH - 2);
            ctx.fillStyle = `rgba(255, 250, 225, ${0.85 * solarActive})`;
            ctx.beginPath();
            ctx.arc(gx, gy, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Solar Inverter & Step-Up Kiosk on the right edge of the PV array
    const invX = startX + areaW - 10;
    const invW = 14;
    const invH = 16;
    ctx.fillStyle = palette.paperFill;
    ctx.fillRect(invX, groundY - invH, invW, invH);
    ctx.strokeRect(invX, groundY - invH, invW, invH);

    // Status indicator LED on inverter (glows warm amber when solar is generating)
    ctx.fillStyle = solarActive > 0.05 ? '#E59A2E' : palette.inkMuted;
    ctx.beginPath();
    ctx.arc(invX + invW * 0.5, groundY - invH + 5, 2, 0, Math.PI * 2);
    ctx.fill();

    // Roof insulator terminal
    const invTopX = invX + invW * 0.5;
    const invTopY = groundY - invH - 6;
    ctx.beginPath();
    ctx.moveTo(invTopX, groundY - invH);
    ctx.lineTo(invTopX, invTopY);
    ctx.stroke();

    ctx.restore();

    return {
      inverterTop: { x: invTopX, y: invTopY }
    };
  }

  function drawSubstation(palette, metrics, groundY) {
    const isHighlighted = hoveredAsset === 'bess' || selectedAsset === 'bess';
    const subX = width * 0.395;
    const subW = width * 0.068;
    const baseY = groundY;

    hitboxes.bess = { x: subX - 4, y: baseY - 46, w: subW + 8, h: 48 };

    ctx.save();
    ctx.strokeStyle = isHighlighted ? '#2A8C82' : palette.ink;
    ctx.fillStyle = palette.paperFill;
    ctx.lineWidth = isHighlighted ? 1.35 : 0.95;

    // 1. Step-Up Transformer Bay on Left
    const tx = subX;
    const tw = subW * 0.34;
    const th = 22;
    ctx.fillRect(tx, baseY - th, tw, th);
    ctx.strokeRect(tx, baseY - th, tw, th);

    // Porcelain bushings
    ctx.beginPath();
    ctx.moveTo(tx + tw * 0.3, baseY - th);
    ctx.lineTo(tx + tw * 0.3, baseY - th - 9);
    ctx.moveTo(tx + tw * 0.7, baseY - th);
    ctx.lineTo(tx + tw * 0.7, baseY - th - 9);
    ctx.stroke();

    // 2. Prominent Multi-Container Grid BESS Battery Bank on Right
    const bessX = tx + tw + 4;
    const bessW = subW - tw - 4;
    const unitH = 14;
    const isCharging = metrics.batteryPower < 0;
    const isDischarging = metrics.batteryPower > 0;
    const statusColor = batteryColor(metrics.batteryPower);
    const balNorm = metrics.batteryCharge;

    // Two stacked modular battery enclosures with glowing State-of-Charge meters
    for (let tier = 0; tier < 2; tier++) {
      const uy = baseY - (tier + 1) * unitH;
      ctx.fillStyle = palette.paperFill;
      ctx.fillRect(bessX, uy, bessW, unitH);
      ctx.strokeRect(bessX, uy, bessW, unitH);

      // Battery terminal cap on top tier
      if (tier === 1) {
        ctx.fillRect(bessX + bessW * 0.25, uy - 3, bessW * 0.5, 3);
        ctx.strokeRect(bessX + bessW * 0.25, uy - 3, bessW * 0.5, 3);
      }

      // Illuminated 4-segment State-of-Charge LED bar inside each enclosure
      const pad = 3;
      const barW = bessW - pad * 2;
      const barH = 4.5;
      const barY = uy + (unitH - barH) * 0.5;
      ctx.fillStyle = palette.night > 0.5 ? '#0F1A2E' : '#E5E7EB';
      ctx.fillRect(bessX + pad, barY, barW, barH);

      ctx.fillStyle = statusColor;
      ctx.fillRect(bessX + pad, barY, barW * balNorm, barH);

      // Cell divider ticks
      ctx.save();
      ctx.globalAlpha = 0.55;
      for (let seg = 1; seg <= 3; seg++) {
        const sx = bessX + pad + (barW * seg) / 4;
        ctx.beginPath();
        ctx.moveTo(sx, barY);
        ctx.lineTo(sx, barY + barH);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Animated Charge / Discharge directional arrow indicator above BESS
    if (isCharging || isDischarging) {
      const pulse = 0.5 + 0.5 * Math.sin((sceneTime * 1000) * 0.006);
      const cx = bessX + bessW * 0.5;
      const ay = baseY - unitH * 2 - 11 + (isCharging ? pulse * 2.5 : -pulse * 2.5);
      ctx.strokeStyle = statusColor;
      ctx.fillStyle = statusColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (isCharging) {
        ctx.moveTo(cx, ay - 5);
        ctx.lineTo(cx, ay + 2);
        ctx.moveTo(cx - 3, ay - 1);
        ctx.lineTo(cx, ay + 2);
        ctx.lineTo(cx + 3, ay - 1);
      } else {
        ctx.moveTo(cx, ay + 2);
        ctx.lineTo(cx, ay - 5);
        ctx.moveTo(cx - 3, ay - 2);
        ctx.lineTo(cx, ay - 5);
        ctx.lineTo(cx + 3, ay - 2);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawIndustrialDistrict(palette, metrics, groundY) {
    const isHighlighted = hoveredAsset === 'industrial' || selectedAsset === 'industrial';
    const indX = width * 0.475;
    const indW = width * 0.145;
    const indActivity = Math.max(0, (metrics.industrial - 105) / 265);

    hitboxes.industrial = {
      x: indX - 6,
      y: groundY - height * 0.19,
      w: indW + 12,
      h: height * 0.19
    };

    ctx.save();
    ctx.strokeStyle = isHighlighted ? '#C84B31' : palette.ink;
    ctx.fillStyle = palette.paperFill;
    ctx.lineWidth = isHighlighted ? 1.4 : 0.95;

    // 1. Twin Storage Silos & Overhead Pipe Bridge on the Left
    const siloW = indW * 0.075;
    const siloH = height * 0.088;
    for (let s = 0; s < 2; s++) {
      const sx = indX + s * (siloW + 2.5);
      ctx.fillStyle = palette.paperFill;
      ctx.fillRect(sx, groundY - siloH, siloW, siloH);
      ctx.strokeRect(sx, groundY - siloH, siloW, siloH);

      // Domed silo cap & horizontal reinforcement bands
      ctx.beginPath();
      ctx.arc(sx + siloW * 0.5, groundY - siloH, siloW * 0.5, Math.PI, 0);
      ctx.moveTo(sx, groundY - siloH * 0.66);
      ctx.lineTo(sx + siloW, groundY - siloH * 0.66);
      ctx.moveTo(sx, groundY - siloH * 0.33);
      ctx.lineTo(sx + siloW, groundY - siloH * 0.33);
      ctx.stroke();
    }

    // Overhead pipe bridge connecting silos to main factory hall
    const pipeY = groundY - siloH * 0.78;
    ctx.beginPath();
    ctx.moveTo(indX + siloW * 2 + 2.5, pipeY);
    ctx.lineTo(indX + indW * 0.21, pipeY);
    ctx.moveTo(indX + siloW * 2 + 2.5, pipeY + 3.5);
    ctx.lineTo(indX + indW * 0.21, pipeY + 3.5);
    ctx.stroke();

    // 2. Tall Brick/Steel Smokestack with Warning Bands & Animated Steam
    const stackX = indX + indW * 0.23;
    const stackW = Math.max(7, indW * 0.055);
    const stackH = height * 0.165;
    ctx.fillStyle = palette.paperFill;
    ctx.fillRect(stackX, groundY - stackH, stackW, stackH);
    ctx.strokeRect(stackX, groundY - stackH, stackW, stackH);

    // Vermilion aviation warning bands near top of smokestack
    ctx.fillStyle = '#C84B31';
    ctx.fillRect(stackX, groundY - stackH + 5, stackW, 4);
    ctx.strokeRect(stackX, groundY - stackH + 5, stackW, 4);
    ctx.fillRect(stackX, groundY - stackH + 14, stackW, 4);
    ctx.strokeRect(stackX, groundY - stackH + 14, stackW, 4);

    // Smokestack aircraft warning beacon at night
    if (palette.night > 0.25) {
      const stackBlink = 0.4 + 0.6 * Math.max(0, Math.sin((sceneTime * 1000) * 0.004));
      ctx.fillStyle = `rgba(225, 65, 50, ${palette.night * stackBlink})`;
      ctx.beginPath();
      ctx.arc(stackX + stackW * 0.5, groundY - stackH - 2.5, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated Steam Puffs when Industrial Load is active
    if (indActivity > 0.15) {
      const t = (sceneTime * 1000) * 0.0012;
      ctx.save();
      ctx.strokeStyle = palette.inkMuted;
      ctx.lineWidth = 0.85;
      for (let p = 0; p < 3; p++) {
        const age = (t + p * 0.33) % 1;
        const px = stackX + stackW * 0.5 + age * 24 + Math.sin(age * 6) * 3;
        const py = groundY - stackH - 6 - age * 28;
        const pr = (3 + age * 7) * indActivity;
        ctx.globalAlpha = (1 - age) * 0.55 * indActivity;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Main Sawtooth Roof Factory Hall with Structural Bays & Roller Shutters
    const hallX = indX + indW * 0.19;
    const hallW = indW * 0.58;
    const wallH = height * 0.072;
    const toothH = height * 0.025;
    const teeth = 3;
    const toothW = hallW / teeth;

    ctx.fillStyle = palette.paperFill;
    ctx.beginPath();
    ctx.moveTo(hallX, groundY);
    ctx.lineTo(hallX, groundY - wallH);
    for (let k = 0; k < teeth; k++) {
      const tx = hallX + k * toothW;
      ctx.lineTo(tx + toothW * 0.72, groundY - wallH - toothH);
      ctx.lineTo(tx + toothW, groundY - wallH);
    }
    ctx.lineTo(hallX + hallW, groundY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Structural steel wall columns, clerestory windows, and loading bay shutters
    const winGlow = indActivity > 0.15 ? lerpColor(palette.windowGlow, '#F7C96B', indActivity) : palette.windowGlow;
    for (let k = 0; k < teeth; k++) {
      const bx = hallX + k * toothW;

      if (k > 0) {
        ctx.beginPath();
        ctx.moveTo(bx, groundY - wallH);
        ctx.lineTo(bx, groundY);
        ctx.stroke();
      }

      // Upper multi-pane clerestory factory window
      const winW = toothW * 0.64;
      const winH = wallH * 0.25;
      const winX = bx + toothW * 0.18;
      const winY = groundY - wallH * 0.78;
      ctx.fillStyle = winGlow;
      ctx.fillRect(winX, winY, winW, winH);
      ctx.strokeRect(winX, winY, winW, winH);

      // Window mullions
      ctx.beginPath();
      ctx.moveTo(winX + winW * 0.5, winY);
      ctx.lineTo(winX + winW * 0.5, winY + winH);
      ctx.stroke();

      // Ground-level slatted industrial roller shutter door
      const doorW = toothW * 0.54;
      const doorH = wallH * 0.36;
      const doorX = bx + toothW * 0.23;
      const doorY = groundY - doorH;
      ctx.fillStyle = palette.groundFill;
      ctx.fillRect(doorX, doorY, doorW, doorH);
      ctx.strokeRect(doorX, doorY, doorW, doorH);

      ctx.beginPath();
      for (let sl = 1; sl <= 3; sl++) {
        const sy = doorY + (doorH * sl) / 4;
        ctx.moveTo(doorX, sy);
        ctx.lineTo(doorX + doorW, sy);
      }
      ctx.stroke();
    }

    // 4. Right Annex Building with Roof Monitor & Exterior Stair
    const annexX = hallX + hallW;
    const annexW = indW * 0.23;
    const annexH = wallH * 0.82;
    ctx.fillStyle = palette.paperFill;
    ctx.fillRect(annexX, groundY - annexH, annexW, annexH);
    ctx.strokeRect(annexX, groundY - annexH, annexW, annexH);

    // Roof ventilation monitor
    const monW = annexW * 0.56;
    const monH = 5;
    ctx.fillRect(annexX + annexW * 0.22, groundY - annexH - monH, monW, monH);
    ctx.strokeRect(annexX + annexW * 0.22, groundY - annexH - monH, monW, monH);

    // Annex illuminated control-room window & vermilion loading canopy
    ctx.fillStyle = winGlow;
    ctx.fillRect(annexX + 4, groundY - annexH + 6, annexW - 8, 7);
    ctx.strokeRect(annexX + 4, groundY - annexH + 6, annexW - 8, 7);

    ctx.fillStyle = '#C84B31';
    ctx.fillRect(annexX + 2, groundY - annexH * 0.45, annexW - 4, 3);
    ctx.strokeRect(annexX + 2, groundY - annexH * 0.45, annexW - 4, 3);

    ctx.restore();
  }

  function drawIndoorPerson(ctx, type, cx, bottomY, winW, winH, phase, inkColor) {
    ctx.save();
    ctx.fillStyle = inkColor;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 1.05;
    ctx.globalAlpha = 0.82;

    const headR = Math.max(1.7, Math.min(2.3, winH * 0.14));

    if (type === 'desk') {
      const deskY = bottomY - winH * 0.24;
      ctx.beginPath();
      ctx.moveTo(cx - winW * 0.28, deskY);
      ctx.lineTo(cx + winW * 0.24, deskY);
      ctx.moveTo(cx - winW * 0.22, deskY);
      ctx.lineTo(cx - winW * 0.22, bottomY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx + winW * 0.14, deskY - 0.5);
      ctx.lineTo(cx + winW * 0.22, deskY - 4.5);
      ctx.stroke();

      const nod = Math.sin(phase) * 0.6;
      const px = cx - winW * 0.08;
      ctx.beginPath();
      ctx.arc(px + nod, deskY - headR * 2.5, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(px - headR * 1.1, deskY - headR * 1.4, headR * 2.2, winH * 0.26, 1.5);
      ctx.fill();
    } else if (type === 'table') {
      const tableY = bottomY - winH * 0.22;
      ctx.beginPath();
      ctx.moveTo(cx - winW * 0.24, tableY);
      ctx.lineTo(cx + winW * 0.24, tableY);
      ctx.moveTo(cx, tableY);
      ctx.lineTo(cx, bottomY);
      ctx.stroke();

      [-1, 1].forEach((dir, idx) => {
        const sway = Math.sin(phase + idx * 1.8) * 0.7;
        const px = cx + dir * winW * 0.20;
        ctx.beginPath();
        ctx.arc(px + sway, tableY - headR * 2.4, headR * 0.95, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(px - headR, tableY - headR * 1.3, headR * 2, winH * 0.24, 1.5);
        ctx.fill();
      });
    } else {
      const sway = Math.sin(phase) * 1.1;
      const px = cx + sway;
      const bodyTop = bottomY - winH * 0.54;
      ctx.beginPath();
      ctx.arc(px, bodyTop - headR * 1.3, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(px - headR * 1.15, bodyTop, headR * 2.3, winH * 0.54, 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawResidentialDistrict(palette, metrics, groundY) {
    const isHighlighted = hoveredAsset === 'residential' || selectedAsset === 'residential';
    const resStartX = width * 0.625;
    const resTotalW = width * 0.205;

    hitboxes.residential = {
      x: resStartX - 6,
      y: groundY - height * 0.18,
      w: resTotalW + 12,
      h: height * 0.18
    };

    ctx.save();
    ctx.strokeStyle = isHighlighted ? '#E5A93B' : palette.ink;
    ctx.lineWidth = isHighlighted ? 1.4 : 0.95;

    const b1W = resTotalW * 0.34;
    const b2W = resTotalW * 0.33;
    const b3W = resTotalW * 0.31;

    const buildings = [
      { x: resStartX, w: b1W, h: height * 0.125, hasRedAwning: false, hasChimney: false, sceneA: 'desk', sceneB: 'stand' },
      { x: resStartX + b1W + 2, w: b2W, h: height * 0.145, hasRedAwning: true, hasChimney: false, sceneA: 'table', sceneB: 'stand' },
      { x: resStartX + b1W + b2W + 4, w: b3W, h: height * 0.118, hasRedAwning: false, hasChimney: true, sceneA: 'stand', sceneB: 'desk' }
    ];

    const lightStrength = Math.max(palette.night * 0.95, metrics.resActivity * 0.9);
    const litColor = lerpColor(palette.windowGlow, '#F7C96B', lightStrength);
    const now = (sceneTime * 1000) * 0.0018;

    buildings.forEach((b, idx) => {
      const topY = groundY - b.h;
      const midY = groundY - b.h * 0.52;

      ctx.fillStyle = palette.paperFill;
      ctx.fillRect(b.x, topY, b.w, b.h);
      ctx.strokeRect(b.x, topY, b.w, b.h);

      if (b.hasChimney) {
        const chX = b.x + b.w * 0.76;
        const chTop = topY - height * 0.048;
        ctx.fillRect(chX, chTop, 6, topY - chTop);
        ctx.strokeRect(chX, chTop, 6, topY - chTop);
      }

      ctx.fillStyle = palette.paperFill;
      ctx.beginPath();
      ctx.moveTo(b.x - 4, topY);
      ctx.lineTo(b.x + b.w + 4, topY);
      ctx.lineTo(b.x + b.w - 2, topY - 12);
      ctx.lineTo(b.x + 2, topY - 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.strokeStyle = palette.inkMuted;
      ctx.lineWidth = 0.65;
      for (let rx = b.x + 3; rx < b.x + b.w - 2; rx += 5) {
        ctx.beginPath();
        ctx.moveTo(rx, topY - 12);
        ctx.lineTo(rx - 1, topY);
        ctx.stroke();
      }
      ctx.restore();

      ctx.beginPath();
      ctx.moveTo(b.x - 2, midY);
      ctx.lineTo(b.x + b.w + 2, midY);
      ctx.stroke();

      const winW = b.w * 0.34;
      const winH = b.h * 0.28;
      const winY = topY + (midY - topY - winH) * 0.5;
      const winPositions = [b.x + b.w * 0.11, b.x + b.w * 0.55];

      winPositions.forEach((wx, wIdx) => {
        ctx.fillStyle = litColor;
        ctx.fillRect(wx, winY, winW, winH);
        ctx.strokeRect(wx, winY, winW, winH);

        if (lightStrength > 0.32) {
          const sceneType = wIdx === 0 ? b.sceneA : b.sceneB;
          drawIndoorPerson(
            ctx,
            sceneType,
            wx + winW * 0.5,
            winY + winH,
            winW,
            winH,
            now + idx * 1.3 + wIdx * 2.1,
            '#2C2416'
          );
        }

        ctx.beginPath();
        ctx.moveTo(wx + winW * 0.5, winY);
        ctx.lineTo(wx + winW * 0.5, winY + winH);
        ctx.moveTo(wx, winY + winH * 0.5);
        ctx.lineTo(wx + winW, winY + winH * 0.5);
        ctx.stroke();
      });

      const doorW = b.w * 0.34;
      const doorH = (groundY - midY) * 0.72;
      const doorX = b.x + (b.w - doorW) * 0.5;
      const doorY = groundY - doorH;

      ctx.fillStyle = lightStrength > 0.35 ? litColor : palette.paperFill;
      ctx.fillRect(doorX, doorY, doorW, doorH);
      ctx.strokeRect(doorX, doorY, doorW, doorH);

      if (lightStrength > 0.42 && idx === 1) {
        drawIndoorPerson(
          ctx,
          'stand',
          doorX + doorW * 0.5,
          doorY + doorH,
          doorW,
          doorH * 0.85,
          now + 0.7,
          '#2C2416'
        );
      }

      ctx.beginPath();
      for (let lx = doorX + 3; lx < doorX + doorW - 1; lx += 3.5) {
        ctx.moveTo(lx, doorY);
        ctx.lineTo(lx, groundY);
      }
      ctx.stroke();

      if (b.hasRedAwning) {
        ctx.fillStyle = '#C84B31';
        ctx.beginPath();
        ctx.moveTo(b.x + 6, midY + 2);
        ctx.lineTo(b.x + b.w - 6, midY + 2);
        ctx.lineTo(b.x + b.w - 2, midY + 11);
        ctx.lineTo(b.x + 2, midY + 11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    });

    ctx.restore();

    // Draw strolling pedestrians and passing cyclists along the town street & promenade
    drawStreetLife(palette, groundY);

    // Warm architectural promenade streetlamps illuminating the town sidewalk at dusk/night
    const lampPositions = [resStartX + b1W, resStartX + b1W + b2W + 2, resStartX + resTotalW - 4];
    lampPositions.forEach((lx) => {
      ctx.save();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(lx, groundY + 11);
      ctx.lineTo(lx, groundY - 12);
      ctx.lineTo(lx + 3, groundY - 14);
      ctx.stroke();

      if (palette.night > 0.25) {
        const glow = ctx.createRadialGradient(lx + 3, groundY - 13, 1, lx + 3, groundY - 4, 24);
        glow.addColorStop(0, `rgba(247, 201, 107, ${0.42 * palette.night})`);
        glow.addColorStop(1, 'rgba(247, 201, 107, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx + 3, groundY - 6, 24, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  function drawStreetLife(palette, groundY) {
    const streetY = groundY + 7;
    ctx.save();
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 0.95;

    streetActors.forEach((actor) => {
      const ax = actor.x * width;
      const legSwing = Math.sin(actor.phase) * 2.8;

      if (actor.type === 'cyclist') {
        ctx.save();
        ctx.translate(ax, streetY);
        if (actor.dir < 0) ctx.scale(-1, 1);

        // Bicycle wheels
        ctx.beginPath();
        ctx.arc(-5.5, -3.5, 3.3, 0, Math.PI * 2);
        ctx.arc(5.5, -3.5, 3.3, 0, Math.PI * 2);
        ctx.stroke();

        // Frame & handlebars
        ctx.beginPath();
        ctx.moveTo(-5.5, -3.5);
        ctx.lineTo(-0.5, -7.5);
        ctx.lineTo(4.5, -7.5);
        ctx.lineTo(5.5, -3.5);
        ctx.moveTo(-0.5, -7.5);
        ctx.lineTo(-1.5, -10.5);
        ctx.moveTo(4.5, -7.5);
        ctx.lineTo(3.8, -11.5);
        ctx.stroke();

        // Cyclist silhouette
        ctx.fillStyle = actor.color;
        ctx.beginPath();
        ctx.arc(1.2, -15.5, 2.0, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-1.5, -10.2);
        ctx.lineTo(1.2, -13.5);
        ctx.lineTo(3.8, -11.2);
        ctx.stroke();

        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(ax, streetY);
        if (actor.dir < 0) ctx.scale(-1, 1);

        // Walking legs
        ctx.beginPath();
        ctx.moveTo(0, -6.5);
        ctx.lineTo(-legSwing, 0);
        ctx.moveTo(0, -6.5);
        ctx.lineTo(legSwing, 0);
        ctx.stroke();

        // Torso & head
        ctx.fillStyle = actor.color;
        ctx.beginPath();
        ctx.roundRect(-2.0, -12.5, 4.0, 6.5, 1.5);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, -14.8, 1.9, 0, Math.PI * 2);
        ctx.fill();

        // Optional vermilion parasol
        if (actor.hasUmbrella) {
          ctx.beginPath();
          ctx.moveTo(1.5, -10.5);
          ctx.lineTo(2.5, -19.5);
          ctx.stroke();

          ctx.fillStyle = '#C84B31';
          ctx.beginPath();
          ctx.arc(2.5, -19.5, 6.5, Math.PI, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        ctx.restore();
      }
    });

    ctx.restore();
  }

  function drawGroundAndRiver(palette, groundY, damAnchors) {
    const riverTopY = groundY + 14;
    const riverH = height - riverTopY;

    ctx.save();

    // Town ground promenade & industrial yard
    ctx.fillStyle = palette.groundFill;
    ctx.fillRect(0, groundY, width * 0.855, 14);

    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(width * 0.855, groundY);
    ctx.stroke();

    // Stone embankment coping blocks along the town waterfront
    ctx.strokeStyle = palette.inkMuted;
    ctx.lineWidth = 0.7;
    for (let sx = 12; sx < width * 0.85; sx += 38) {
      ctx.beginPath();
      ctx.moveTo(sx, groundY + 4);
      ctx.lineTo(sx + 18, groundY + 4);
      ctx.stroke();
    }

    // Free-flowing river descending from the mountain hydroelectric dam on the right,
    // curving beside the townhomes, and flowing across the foreground channel
    const gorgeLeftX = damAnchors.damOutflowX - 18;
    const gorgeRightX = damAnchors.damOutflowX + 20;
    const gorgeTopY = damAnchors.damOutflowY;

    ctx.fillStyle = palette.riverFill;
    ctx.beginPath();
    ctx.moveTo(gorgeLeftX, gorgeTopY);
    ctx.quadraticCurveTo(width * 0.852, groundY - 10, width * 0.848, riverTopY);
    ctx.lineTo(0, riverTopY);
    ctx.lineTo(0, height);
    ctx.lineTo(width, height);
    ctx.lineTo(width, groundY + 2);
    ctx.quadraticCurveTo(width * 0.90, groundY - 6, gorgeRightX, gorgeTopY);
    ctx.closePath();
    ctx.fill();

    // Riverbanks & masonry seawall ink linework
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(gorgeLeftX, gorgeTopY);
    ctx.quadraticCurveTo(width * 0.852, groundY - 10, width * 0.848, riverTopY);
    ctx.lineTo(0, riverTopY);

    ctx.moveTo(gorgeRightX, gorgeTopY);
    ctx.quadraticCurveTo(width * 0.90, groundY - 6, width, groundY + 2);
    ctx.stroke();

    // Subtle warm golden water reflections beneath the lit townhomes at dusk/night
    if (palette.night > 0.25) {
      const nowRef = (sceneTime * 1000) * 0.0025;
      ctx.save();
      ctx.strokeStyle = `rgba(247, 201, 107, ${0.28 * palette.night})`;
      ctx.lineWidth = 1.2;
      for (let r = 0; r < 7; r++) {
        const rx = width * (0.64 + r * 0.028) + Math.sin(nowRef + r) * 3;
        const ry = riverTopY + 10 + (r % 3) * 11;
        ctx.beginPath();
        ctx.moveTo(rx - 10, ry);
        ctx.lineTo(rx + 10, ry);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Weeping willow tree on the right town embankment beside the river
    const willowX = width * 0.838;
    const willowY = groundY;
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(willowX, willowY);
    ctx.quadraticCurveTo(willowX + 2, willowY - 16, willowX + 6, willowY - 26);
    ctx.stroke();

    ctx.strokeStyle = palette.inkMuted;
    ctx.lineWidth = 0.7;
    for (let b = -3; b <= 3; b++) {
      ctx.beginPath();
      ctx.moveTo(willowX + 6, willowY - 26);
      ctx.quadraticCurveTo(willowX + 6 + b * 4.5, willowY - 14, willowX + 5 + b * 5.2, willowY + 4);
      ctx.stroke();
    }

    // Animated river ripples flowing down from the mountain gorge and across the channel
    const t = (sceneTime * 1000) * 0.0015;
    ctx.strokeStyle = palette.inkMuted;
    ctx.lineWidth = 0.8;

    for (let i = 0; i < 6; i++) {
      const prog = (t * 0.5 + i / 6) % 1;
      const ry = gorgeTopY + prog * (riverTopY + 12 - gorgeTopY);
      const rx = lerp(damAnchors.damOutflowX, width * 0.865, prog) + Math.sin(prog * 8 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(rx - 6, ry);
      ctx.lineTo(rx + 6, ry);
      ctx.stroke();
    }

    for (let i = 0; i < 16; i++) {
      const rx = (((i * 97) % 100) / 100) * width - ((t * 22 + i * 17) % 45);
      const ry = riverTopY + 12 + ((i * 29) % Math.max(20, riverH - 20));
      const rw = 16 + (i % 3) * 10;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + rw, ry);
      ctx.stroke();
    }

    // Coastal Cargo Ship transferring wooden barrels along the town waterfront
    const shipX = width * (0.83 - riverBoat.progress * 0.34);
    const shipY = riverTopY + Math.min(26, riverH * 0.34) + Math.sin(t * 2.1) * 1.1;

    ctx.save();
    ctx.translate(shipX, shipY);
    ctx.strokeStyle = palette.ink;
    ctx.fillStyle = palette.paperFill;
    ctx.lineWidth = 0.95;

    ctx.beginPath();
    ctx.moveTo(-36, -4);
    ctx.lineTo(-27, 4);
    ctx.lineTo(29, 4);
    ctx.lineTo(35, -3);
    ctx.lineTo(25, -3);
    ctx.lineTo(23, -1);
    ctx.lineTo(-24, -1);
    ctx.lineTo(-26, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#C84B31';
    ctx.fillRect(-26, 1.5, 54, 2.2);

    ctx.fillStyle = palette.paperFill;
    ctx.fillRect(14, -9, 10, 8);
    ctx.strokeRect(14, -9, 10, 8);
    ctx.fillRect(16, -13, 7, 4);
    ctx.strokeRect(16, -13, 7, 4);
    ctx.beginPath();
    ctx.moveTo(19.5, -13);
    ctx.lineTo(19.5, -18);
    ctx.stroke();

    ctx.fillStyle = '#D9A05B';
    const barrelPositions = [
      { bx: -19, by: -6 }, { bx: -12.5, by: -6 }, { bx: -6, by: -6 }, { bx: 0.5, by: -6 }, { bx: 7, by: -6 },
      { bx: -15.8, by: -10.5 }, { bx: -9.3, by: -10.5 }, { bx: -2.8, by: -10.5 }, { bx: 3.7, by: -10.5 }
    ];
    barrelPositions.forEach((bp) => {
      ctx.beginPath();
      ctx.roundRect(bp.bx, bp.by, 5.4, 4.5, 1.2);
      ctx.fill();
      ctx.stroke();
    });

    ctx.strokeStyle = palette.ink;
    ctx.beginPath();
    ctx.moveTo(-4, -1);
    ctx.lineTo(-4, -19);
    ctx.lineTo(-17, -13);
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  function drawLatticePylon(ctx, x, baseY, topY, armWidth, scale, isHighlighted, palette) {
    ctx.save();
    ctx.strokeStyle = isHighlighted ? '#2A8C82' : palette.ink;
    ctx.lineWidth = (isHighlighted ? 1.15 : 0.85) * scale;

    const h = baseY - topY;
    const baseHalf = 11 * scale;
    const waistHalf = 3.6 * scale;
    const waistY = topY + h * 0.34;
    const topArmY = topY + h * 0.10;
    const midArmY = topY + h * 0.21;
    const lowArmY = topY + h * 0.32;

    ctx.beginPath();
    ctx.moveTo(x - baseHalf, baseY);
    ctx.lineTo(x - waistHalf, waistY);
    ctx.lineTo(x - waistHalf * 0.72, topY);
    ctx.lineTo(x + waistHalf * 0.72, topY);
    ctx.lineTo(x + waistHalf, waistY);
    ctx.lineTo(x + baseHalf, baseY);
    ctx.stroke();

    const levels = 5;
    for (let i = 0; i < levels; i++) {
      const t0 = i / levels;
      const t1 = (i + 1) / levels;
      const y0 = lerp(baseY, waistY, t0);
      const y1 = lerp(baseY, waistY, t1);
      const hw0 = lerp(baseHalf, waistHalf, t0);
      const hw1 = lerp(baseHalf, waistHalf, t1);

      ctx.beginPath();
      ctx.moveTo(x - hw0, y0);
      ctx.lineTo(x + hw1, y1);
      ctx.moveTo(x + hw0, y0);
      ctx.lineTo(x - hw1, y1);
      ctx.moveTo(x - hw1, y1);
      ctx.lineTo(x + hw1, y1);
      ctx.stroke();
    }

    const topSpan = armWidth * 0.44 * scale;
    const midSpan = armWidth * 0.56 * scale;
    const lowSpan = armWidth * 0.48 * scale;

    ctx.beginPath();
    ctx.moveTo(x - topSpan, topArmY);
    ctx.lineTo(x + topSpan, topArmY);
    ctx.lineTo(x + waistHalf * 0.8, topArmY + 4 * scale);
    ctx.lineTo(x - waistHalf * 0.8, topArmY + 4 * scale);
    ctx.closePath();

    ctx.moveTo(x - midSpan, midArmY);
    ctx.lineTo(x + midSpan, midArmY);
    ctx.lineTo(x + waistHalf * 0.9, midArmY + 5 * scale);
    ctx.lineTo(x - waistHalf * 0.9, midArmY + 5 * scale);
    ctx.closePath();

    ctx.moveTo(x - lowSpan, lowArmY);
    ctx.lineTo(x + lowSpan, lowArmY);
    ctx.lineTo(x + waistHalf, lowArmY + 4.5 * scale);
    ctx.lineTo(x - waistHalf, lowArmY + 4.5 * scale);
    ctx.closePath();
    ctx.stroke();

    const insLen = 4.5 * scale;
    const phasePoints = [
      { x: x - topSpan + 2 * scale, y: topArmY + insLen },
      { x: x + midSpan - 2 * scale, y: midArmY + insLen },
      { x: x - lowSpan + 2 * scale, y: lowArmY + insLen }
    ];

    phasePoints.forEach((pt, idx) => {
      const armBaseY = idx === 0 ? topArmY : idx === 1 ? midArmY : lowArmY;
      ctx.beginPath();
      ctx.moveTo(pt.x, armBaseY);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    });

    ctx.restore();
    return {
      phases: phasePoints,
      top: { x, y: topY }
    };
  }

  function drawPowerPulses(ctx, p0, p1, sag, speed, direction, color, alpha, phaseOffset = 0) {
    wireSpans.push({ p0, p1, sag });
    if (alpha <= 0.03) return;
    const now = (sceneTime * 1000) * 0.001;
    const count = 3;
    ctx.save();
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      let t = ((now * speed + i / count + phaseOffset) % 1 + 1) % 1;
      if (direction < 0) t = 1 - t;

      const midX = (p0.x + p1.x) * 0.5;
      const midY = (p0.y + p1.y) * 0.5 + sag;
      const inv = 1 - t;
      const x = inv * inv * p0.x + 2 * inv * t * midX + t * t * p1.x;
      const y = inv * inv * p0.y + 2 * inv * t * midY + t * t * p1.y;

      ctx.globalAlpha = alpha * Math.sin(t * Math.PI);
      ctx.beginPath();
      ctx.arc(x, y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTransmissionGrid(palette, metrics, groundY, damAnchors, windAnchors, solarAnchors) {
    const isTowerHighlighted = hoveredAsset === 'tower' || selectedAsset === 'tower';
    const isLinesHighlighted = hoveredAsset === 'lines' || selectedAsset === 'lines';

    const towerXs = [
      width * 0.23,
      width * 0.42,
      width * 0.61,
      width * 0.79
    ];

    const anchors = towerXs.map((tx, idx) => {
      const baseY = idx === 0 ? getLeftHillY(tx, groundY) + 2 : groundY;
      const topY = groundY - height * (idx === 0 ? 0.30 : 0.27);
      const armW = idx === 0 ? 34 : 38;
      return drawLatticePylon(ctx, tx, baseY, topY, armW, 1.0, isTowerHighlighted, palette);
    });

    hitboxes.tower = towerXs.map((x, index) => {
      const towerHeight = height * (index === 0 ? 0.30 : 0.27);
      return { x: x - 24, y: groundY - towerHeight, w: 48, h: towerHeight };
    });

    const mtnTowerX = width * 0.835;
    const mtnTowerBaseY = groundY - height * 0.14;
    const mtnTowerTopY = groundY - height * 0.29;
    const mtnAnchor = drawLatticePylon(ctx, mtnTowerX, mtnTowerBaseY, mtnTowerTopY, 24, 0.72, isTowerHighlighted, palette);
    hitboxes.tower.push({ x: mtnTowerX - 20, y: mtnTowerTopY, w: 40, h: mtnTowerBaseY - mtnTowerTopY });

    ctx.save();
    ctx.strokeStyle = isLinesHighlighted ? '#3B7EA1' : palette.ink;
    ctx.lineWidth = isLinesHighlighted ? 1.35 : 0.8;

    for (let i = 0; i < anchors.length - 1; i++) {
      const a0 = anchors[i];
      const a1 = anchors[i + 1];

      for (let ph = 0; ph < 3; ph++) {
        const p0 = a0.phases[ph];
        const p1 = a1.phases[ph];
        const sag = (14 + ph * 2.5) * (width / 1200);
        const midX = (p0.x + p1.x) * 0.5;
        const midY = (p0.y + p1.y) * 0.5 + sag;

        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(midX, midY, p1.x, p1.y);
        ctx.stroke();

        const pulseCol = i === 0 ? '#2A8C82' : '#E59A2E';
        drawPowerPulses(ctx, p0, p1, sag, 0.36, 1, pulseCol, 0.82, ph * 0.22);
      }
    }

    for (let ph = 0; ph < 3; ph++) {
      const pDam = { x: damAnchors.switchyard.x + (ph - 1) * 2.5, y: damAnchors.switchyard.y + ph * 1.5 };
      const pMtn = mtnAnchor.phases[ph];
      const pTown = anchors[3].phases[ph];

      ctx.beginPath();
      ctx.moveTo(pDam.x, pDam.y);
      ctx.quadraticCurveTo((pDam.x + pMtn.x) * 0.5, (pDam.y + pMtn.y) * 0.5 + 9 + ph, pMtn.x, pMtn.y);

      ctx.moveTo(pMtn.x, pMtn.y);
      ctx.quadraticCurveTo((pMtn.x + pTown.x) * 0.5, (pMtn.y + pTown.y) * 0.5 + 11 + ph, pTown.x, pTown.y);
      ctx.stroke();

      drawPowerPulses(ctx, pDam, pMtn, 9 + ph, 0.42, 1, '#3B7EA1', 0.85, ph * 0.25);
      drawPowerPulses(ctx, pMtn, pTown, 11 + ph, 0.42, 1, '#3B7EA1', 0.85, ph * 0.25 + 0.15);
    }

    const wColl = windAnchors.collectorTop;
    const t0Phases = anchors[0].phases;
    for (let ph = 0; ph < 3; ph++) {
      const target = t0Phases[ph];
      ctx.beginPath();
      ctx.moveTo(wColl.x, wColl.y);
      ctx.quadraticCurveTo((wColl.x + target.x) * 0.5, Math.max(wColl.y, target.y) + 7 + ph * 2, target.x, target.y);
      ctx.stroke();

      drawPowerPulses(ctx, wColl, target, 7 + ph * 2, 0.45, 1, '#2A8C82', 0.85 * metrics.windFactor, ph * 0.25);
    }

    const batteryTerminal = {
      x: width * (0.395 + 0.068 * 0.67) + 2,
      y: groundY - 31,
    };
    const gridTerminal = anchors[1].phases[1];
    ctx.beginPath();
    ctx.moveTo(gridTerminal.x, gridTerminal.y);
    ctx.quadraticCurveTo((gridTerminal.x + batteryTerminal.x) / 2,
      (gridTerminal.y + batteryTerminal.y) / 2 + 4, batteryTerminal.x, batteryTerminal.y);
    ctx.stroke();
    if (metrics.batteryPower !== 0) {
      const direction = metrics.batteryPower > 0 ? -1 : 1;
      drawPowerPulses(ctx, gridTerminal, batteryTerminal, 4, 0.7, direction,
        batteryColor(metrics.batteryPower), 0.85);
    }

    const sInv = solarAnchors.inverterTop;
    const subRoof = { x: width * 0.408, y: groundY - 31 };
    ctx.beginPath();
    ctx.moveTo(sInv.x, sInv.y);
    ctx.quadraticCurveTo((sInv.x + subRoof.x) * 0.5, Math.max(sInv.y, subRoof.y) + 8, subRoof.x, subRoof.y);
    ctx.stroke();

    if (metrics.solarFactor > 0.05) {
      drawPowerPulses(ctx, sInv, subRoof, 8, 0.48, 1, '#E59A2E', 0.9 * metrics.solarFactor);
    }

    ctx.restore();
  }

  function animate(timestamp) {
    pendingFrame = 0;
    const dt = isPlaying && lastTimestamp !== null ? Math.min((timestamp - lastTimestamp) / 1000, 0.1) : 0;
    lastTimestamp = isPlaying && inView ? timestamp : null;
    if (isPlaying && dt > 0) {
      sceneTime += dt;
      simHour = (simHour + dt * 0.85 * speed) % 24;
      timeSlider.value = simHour.toFixed(2);
    }

    resizeDrawing(canvas, ctx, width, height);
    const metrics = getGridMetrics(simHour);
    const palette = getScenePalette(simHour);
    clouds.forEach((c) => {
      c.x += c.speed * dt;
      if (c.x > 1.15) c.x = -0.15;
    });

    birds.forEach((b) => {
      b.x += b.speed * dt;
      b.wingPhase += dt * 7.5;
      if (b.x > 1.08) b.x = -0.08;
    });

    riverBoat.progress += riverBoat.speed * dt;
    if (riverBoat.progress > 1.05) riverBoat.progress = -0.05;

    streetActors.forEach((actor) => {
      actor.x += actor.dir * actor.speed * dt;
      actor.phase += dt * (actor.type === 'cyclist' ? 11 : 6.5);
      if (actor.x > 0.855) actor.dir = -1;
      if (actor.x < 0.465) actor.dir = 1;
    });

    turbines.forEach((t) => {
      const angularVel = 0.32 + metrics.windFactor * 2.55;
      t.angle = (t.angle + angularVel * dt) % (Math.PI * 2);
    });

    ctx.clearRect(0, 0, width, height);
    const groundY = height * 0.78;
    wireSpans.length = 0;

    drawSkyAndCelestial(simHour, palette);
    const damAnchors = drawMountainsAndDam(palette, groundY);
    const windAnchors = drawWindFarm(palette, metrics, groundY);
    const solarAnchors = drawSolarFarm(palette, metrics, groundY);
    drawTransmissionGrid(palette, metrics, groundY, damAnchors, windAnchors, solarAnchors);
    drawSubstation(palette, metrics, groundY);
    drawIndustrialDistrict(palette, metrics, groundY);
    drawResidentialDistrict(palette, metrics, groundY);
    drawGroundAndRiver(palette, groundY, damAnchors);

    drawOverview(palette);
    updateCallout(metrics);
    if (!isPlaying || timestamp - lastReadout >= 90) {
      updateReadouts(metrics);
      lastReadout = timestamp;
    }

    if (isPlaying && inView) requestDraw();
  }

  function setPlaying(playing) {
    isPlaying = playing;
    lastTimestamp = null;
    const label = playing ? 'Pause' : 'Play';
    playIcon.textContent = playing ? '❚❚' : '▶';
    playText.textContent = label;
    playPauseBtn.setAttribute('aria-label', `${label} simulation`);
    requestDraw();
  }

  function selectAsset(key) {
    selectedAsset = key === selectedAsset ? null : key;
    for (const button of assetButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.asset === selectedAsset));
    }
    inspector.hidden = selectedAsset === null;
    if (selectedAsset) {
      const meta = assetMeta[selectedAsset];
      inspectorTitle.textContent = meta.title;
      inspectorSubtitle.textContent = meta.subtitle;
      inspectorDesc.textContent = meta.desc;
      updateReadouts(getGridMetrics(simHour));
      const bounds = inspector.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) inspector.scrollIntoView({ block: 'nearest' });
    }
    requestDraw();
  }

  function dismissInspector() {
    const trigger = assetButtons.find((button) => button.dataset.asset === selectedAsset);
    selectAsset(null);
    (trigger ?? playPauseBtn).focus();
  }

  function scenePoint(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * width / rect.width, y: (event.clientY - rect.top) * height / rect.height };
  }

  function assetAt({ x, y }) {
    for (const key of ['bess', 'solar', 'wind', 'hydro', 'industrial', 'residential', 'tower']) {
      const boxes = Array.isArray(hitboxes[key]) ? hitboxes[key] : [hitboxes[key]];
      if (boxes.some((box) => box && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h)) return key;
    }
    const tolerance = 5 * height / canvas.clientHeight;
    for (const { p0, p1, sag } of wireSpans) {
      const fraction = (x - p0.x) / (p1.x - p0.x);
      if (fraction < 0 || fraction > 1) continue;
      const wireY = lerp(p0.y, p1.y, fraction) + 2 * fraction * (1 - fraction) * sag;
      if (Math.abs(wireY - y) <= tolerance) return 'lines';
    }
    return null;
  }

  canvas.addEventListener('pointermove', (event) => {
    hoverPoint = scenePoint(event);
    hoveredAsset = assetAt(hoverPoint);
    canvas.style.cursor = hoveredAsset ? 'pointer' : '';
    requestDraw();
  });
  canvas.addEventListener('pointerleave', () => {
    hoverPoint = null;
    hoveredAsset = null;
    canvas.style.cursor = '';
    requestDraw();
  });
  canvas.addEventListener('click', (event) => {
    selectAsset(assetAt(scenePoint(event)));
    if (selectedAsset) inspectorTitle.focus({ preventScroll: true });
  });
  for (const button of assetButtons) {
    button.addEventListener('click', () => selectAsset(button.dataset.asset));
  }
  closeInspector.addEventListener('click', dismissInspector);
  study.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && selectedAsset) dismissInspector();
  });

  playPauseBtn.addEventListener('click', () => setPlaying(!isPlaying));
  timeSlider.addEventListener('input', () => {
    simHour = Number(timeSlider.value);
    setPlaying(false);
  });
  for (const button of speedButtons) {
    button.addEventListener('click', () => {
      speed = Number(button.dataset.speed);
      for (const item of speedButtons) item.setAttribute('aria-pressed', String(item === button));
    });
  }

  for (const panel of study.querySelectorAll('[data-simulation-ui]')) panel.hidden = false;
  new ResizeObserver(requestDraw).observe(canvas);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (!inView) lastTimestamp = null;
    else requestDraw();
  }).observe(study);
  setPlaying(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
