import * as THREE from 'three';

function createSeededRandom(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function finalizeColorTexture(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createSoftGlowTexture(
  innerColor: string,
  midColor: string,
  outerColor: string
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.28, midColor);
    grad.addColorStop(0.65, outerColor);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.32, 'rgba(240,242,255,0.82)');
    grad.addColorStop(0.7, 'rgba(190,200,240,0.16)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSunTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const rand = createSeededRandom(101);
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#E99438');
    bg.addColorStop(0.5, '#FFE29B');
    bg.addColorStop(1, '#DF7F28');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle plasma granulation cells
    for (let i = 0; i < 420; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 4 + rand() * 22;
      const bright = rand() > 0.45;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (bright) {
        g.addColorStop(0, `rgba(255,250,214,${(0.18 + rand() * 0.25).toFixed(2)})`);
        g.addColorStop(1, 'rgba(255,180,70,0)');
      } else {
        g.addColorStop(0, `rgba(198,86,20,${(0.14 + rand() * 0.22).toFixed(2)})`);
        g.addColorStop(1, 'rgba(198,86,20,0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return finalizeColorTexture(canvas, anisotropy);
}

export function createPlanetTexture(planetId: string, anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return finalizeColorTexture(canvas, anisotropy);

  const rand = createSeededRandom(planetId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7));

  if (planetId === 'mercury') {
    ctx.fillStyle = '#8F8B86';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 2 + rand() * 14;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(168,162,155,0.22)' : 'rgba(72,68,64,0.28)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (r > 7 && rand() > 0.45) {
        ctx.strokeStyle = 'rgba(205,200,192,0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  } else if (planetId === 'venus') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#C8A776');
    grad.addColorStop(0.28, '#E4CA98');
    grad.addColorStop(0.55, '#CFA86E');
    grad.addColorStop(0.8, '#E8CE9C');
    grad.addColorStop(1, '#BC9662');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const y = rand() * h;
      const bandH = 4 + rand() * 16;
      ctx.fillStyle =
        rand() > 0.5
          ? `rgba(255,244,214,${(0.08 + rand() * 0.12).toFixed(2)})`
          : `rgba(166,120,68,${(0.08 + rand() * 0.14).toFixed(2)})`;
      ctx.fillRect(0, y, w, bandH);
    }
  } else if (planetId === 'earth') {
    // Deep ocean gradient
    const ocean = ctx.createLinearGradient(0, 0, 0, h);
    ocean.addColorStop(0, '#22457A');
    ocean.addColorStop(0.5, '#193C6F');
    ocean.addColorStop(1, '#204274');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, w, h);

    // Stylized continents
    for (let i = 0; i < 16; i++) {
      const cx = rand() * w;
      const cy = 42 + rand() * (h - 84);
      const blobs = 5 + Math.floor(rand() * 7);
      for (let b = 0; b < blobs; b++) {
        const bx = cx + (rand() - 0.5) * 65;
        const by = cy + (rand() - 0.5) * 32;
        const rx = 10 + rand() * 24;
        const ry = 8 + rand() * 16;
        ctx.fillStyle = rand() > 0.35 ? '#3C754F' : '#8F8054';
        ctx.beginPath();
        ctx.ellipse(bx, by, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Polar ice caps
    const north = ctx.createLinearGradient(0, 0, 0, 26);
    north.addColorStop(0, 'rgba(235,243,252,0.95)');
    north.addColorStop(1, 'rgba(235,243,252,0)');
    ctx.fillStyle = north;
    ctx.fillRect(0, 0, w, 26);

    const south = ctx.createLinearGradient(0, h - 24, 0, h);
    south.addColorStop(0, 'rgba(235,243,252,0)');
    south.addColorStop(1, 'rgba(235,243,252,0.95)');
    ctx.fillStyle = south;
    ctx.fillRect(0, h - 24, w, 24);

    // Wispy cloud bands
    for (let i = 0; i < 85; i++) {
      const x = rand() * w;
      const y = rand() * h;
      ctx.fillStyle = `rgba(255,255,255,${(0.08 + rand() * 0.16).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 16 + rand() * 44, 3 + rand() * 7, (rand() - 0.5) * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planetId === 'mars') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#A9593B');
    grad.addColorStop(0.5, '#C96D45');
    grad.addColorStop(1, '#984B31');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 140; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const rx = 8 + rand() * 34;
      const ry = 4 + rand() * 14;
      ctx.fillStyle =
        rand() > 0.45
          ? `rgba(110,48,28,${(0.14 + rand() * 0.2).toFixed(2)})`
          : `rgba(228,150,104,${(0.12 + rand() * 0.16).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Small polar caps
    ctx.fillStyle = 'rgba(244,236,226,0.75)';
    ctx.fillRect(0, 0, w, 9);
    ctx.fillRect(0, h - 8, w, 8);
  } else if (planetId === 'jupiter') {
    const bands = [
      '#9B866E',
      '#CBB79C',
      '#A67B5A',
      '#DFCBB0',
      '#B6835C',
      '#EADAC3',
      '#9E6F4E',
      '#D6BFA2',
      '#8F694E',
      '#C8B093',
      '#A78365',
      '#877463',
    ];
    const bandH = h / bands.length;
    bands.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, i * bandH, w, bandH + 2);
    });
    // Soft turbulent eddies
    for (let i = 0; i < 160; i++) {
      const x = rand() * w;
      const y = rand() * h;
      ctx.fillStyle =
        rand() > 0.5
          ? `rgba(245,232,210,${(0.08 + rand() * 0.14).toFixed(2)})`
          : `rgba(128,78,48,${(0.08 + rand() * 0.16).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 22 + rand() * 58, 2 + rand() * 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Great Red Spot
    const spot = ctx.createRadialGradient(w * 0.62, h * 0.62, 4, w * 0.62, h * 0.62, 26);
    spot.addColorStop(0, '#B84B32');
    spot.addColorStop(0.65, '#C96846');
    spot.addColorStop(1, 'rgba(201,104,70,0)');
    ctx.fillStyle = spot;
    ctx.beginPath();
    ctx.ellipse(w * 0.62, h * 0.62, 30, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (planetId === 'saturn') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#9E9071');
    grad.addColorStop(0.2, '#D8C59B');
    grad.addColorStop(0.4, '#C5AF82');
    grad.addColorStop(0.55, '#E4D3AA');
    grad.addColorStop(0.75, '#BFA97C');
    grad.addColorStop(1, '#928264');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 65; i++) {
      const y = rand() * h;
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(255,244,218,0.11)' : 'rgba(130,108,74,0.11)';
      ctx.fillRect(0, y, w, 2 + rand() * 6);
    }
  } else if (planetId === 'uranus') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#8DC6CE');
    grad.addColorStop(0.5, '#B6E1E6');
    grad.addColorStop(1, '#84BAC4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) {
      const y = rand() * h;
      ctx.fillStyle = 'rgba(220,250,255,0.09)';
      ctx.fillRect(0, y, w, 3 + rand() * 9);
    }
  } else {
    // Neptune
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2744A3');
    grad.addColorStop(0.35, '#3E65D6');
    grad.addColorStop(0.65, '#2E4EB8');
    grad.addColorStop(1, '#21388A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 42; i++) {
      const x = rand() * w;
      const y = rand() * h;
      ctx.fillStyle =
        rand() > 0.65 ? 'rgba(182,210,255,0.22)' : 'rgba(24,42,118,0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y, 20 + rand() * 52, 2 + rand() * 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeColorTexture(canvas, anisotropy);
}

export function createRingTexture(variant: 'saturn' | 'uranus'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (variant === 'saturn') {
      const g = ctx.createLinearGradient(0, 0, size, 0);
      g.addColorStop(0.0, 'rgba(210,192,155,0.0)');
      g.addColorStop(0.12, 'rgba(210,192,155,0.28)');
      g.addColorStop(0.28, 'rgba(232,214,174,0.82)');
      g.addColorStop(0.55, 'rgba(214,195,152,0.72)');
      // Cassini Division gap
      g.addColorStop(0.63, 'rgba(30,28,24,0.08)');
      g.addColorStop(0.68, 'rgba(30,28,24,0.12)');
      g.addColorStop(0.73, 'rgba(204,186,148,0.62)');
      g.addColorStop(0.92, 'rgba(176,158,125,0.32)');
      g.addColorStop(1.0, 'rgba(176,158,125,0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, 32);

      // Fine ringlets
      const rand = createSeededRandom(55);
      for (let x = 24; x < size - 16; x += 2) {
        if (x > 160 && x < 176) continue;
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(255,248,230,0.12)' : 'rgba(95,78,52,0.12)';
        ctx.fillRect(x, 0, 1, 32);
      }
    } else {
      const g = ctx.createLinearGradient(0, 0, size, 0);
      g.addColorStop(0.0, 'rgba(170,220,230,0)');
      g.addColorStop(0.45, 'rgba(170,220,230,0.22)');
      g.addColorStop(0.6, 'rgba(195,235,245,0.36)');
      g.addColorStop(1.0, 'rgba(170,220,230,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, 32);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
