import { useEffect, useMemo, useRef, useState } from 'react';
import * as Astronomy from 'astronomy-engine';
import * as THREE from 'three';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Eye,
  MessageSquare,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { CONSTELLATION_LINES } from '../data/starCatalog';
import { computeSkyMapObjects, computeSkyTonight } from '../lib/astronomy';
import {
  describeEquipmentNeeded,
  describePlainBrightness,
  describeWhereToLook,
  formatDec,
  formatLocalDateTime,
  formatLocalTime,
  formatRa,
  getObjectImageUrl,
} from '../lib/format';
import { createSoftGlowTexture, createStarSpriteTexture } from '../lib/solarSystemTextures';
import type { SkyMapObject, UserPreferences } from '../types/skycast';
import { MoonPhaseGraphic } from './MoonPhaseGraphic';

interface Sky3DViewProps {
  prefs: UserPreferences;
  initialFocusId?: string | null;
  onConsumeInitialFocus?: () => void;
  onAskAssistant: (prompt: string) => void;
}

interface ProjectedLabel {
  id: string;
  text: string;
  x: number;
  y: number;
  visible: boolean;
  kind: 'cardinal' | 'planet' | 'moon' | 'sun' | 'star' | 'constellation';
}

const DOME_RADIUS = 120;
const MIN_FOV = 22;
const MAX_FOV = 82;
const DEFAULT_FOV = 60;
const DEFAULT_YAW_DEG = 180; // Look South initially (typically best planets/Orion/Milky Way view)
const DEFAULT_PITCH_DEG = 26;

function altAzToVec3(altDeg: number, azDeg: number, r = DOME_RADIUS): THREE.Vector3 {
  const alt = THREE.MathUtils.degToRad(altDeg);
  const az = THREE.MathUtils.degToRad(azDeg);
  return new THREE.Vector3(
    r * Math.cos(alt) * Math.sin(az),
    r * Math.sin(alt),
    -r * Math.cos(alt) * Math.cos(az)
  );
}

function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const label = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|Software|Mesa/i.test(label);
  } catch {
    return false;
  }
}

/**
 * Builds an orthonormal 3D rotation matrix converting J2000 equatorial unit vectors
 * directly into the observer's real local horizontal (alt/az) Three.js coordinates.
 */
function buildEquatorialToHorizonMatrix(
  date: Date,
  observer: Astronomy.Observer
): THREE.Matrix4 {
  const toWorld = (raHours: number, decDeg: number) => {
    const h = Astronomy.Horizon(date, observer, raHours, decDeg, 'normal');
    return altAzToVec3(h.altitude, h.azimuth, 1).normalize();
  };
  const ex = toWorld(0, 0); // RA=0h, Dec=0°
  const ey = toWorld(6, 0); // RA=6h, Dec=0°
  const ez = toWorld(0, 90); // North Celestial Pole
  const m = new THREE.Matrix4();
  m.makeBasis(ex, ey, ez);
  return m;
}

function createMilkyWayBandTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    let seed = 7719;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    // Soft diffuse galactic glow ribbon
    for (let x = 0; x < w; x += 2) {
      const wave = Math.sin((x / w) * Math.PI * 2) * 0.45 + Math.cos((x / w) * Math.PI * 4) * 0.25;
      const corePhase = 0.5 + 0.5 * Math.sin(((x / w) * 2 + 0.24) * Math.PI);
      const coreFactor = Math.max(0.28, Math.pow(Math.max(0, corePhase), 1.6));
      const bandGrad = ctx.createLinearGradient(0, h * 0.1, 0, h * 0.9);
      bandGrad.addColorStop(0, 'rgba(90,112,175,0)');
      bandGrad.addColorStop(0.32, `rgba(115,134,198,${(0.06 * coreFactor).toFixed(3)})`);
      bandGrad.addColorStop(0.5, `rgba(210,198,186,${(0.14 * coreFactor).toFixed(3)})`);
      bandGrad.addColorStop(0.68, `rgba(112,126,186,${(0.06 * coreFactor).toFixed(3)})`);
      bandGrad.addColorStop(1, 'rgba(90,112,175,0)');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(x, h * 0.08 + wave * 6, 3, h * 0.84);
    }

    // Fine glowing star cloud puffs
    for (let i = 0; i < 260; i++) {
      const x = rand() * w;
      const spread = (rand() - 0.5) * (rand() - 0.5) * h * 0.72;
      const y = h / 2 + spread;
      const r = 12 + rand() * 38;
      const isWarm = rand() > 0.55;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      if (isWarm) {
        g.addColorStop(0, `rgba(232,216,198,${(0.04 + rand() * 0.06).toFixed(3)})`);
      } else {
        g.addColorStop(0, `rgba(148,172,226,${(0.04 + rand() * 0.06).toFixed(3)})`);
      }
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dark dust lanes subtly carving through center
    for (let i = 0; i < 95; i++) {
      const x = rand() * w;
      const y = h / 2 + (rand() - 0.5) * 28;
      const rx = 10 + rand() * 34;
      const ry = 4 + rand() * 11;
      ctx.fillStyle = `rgba(4,6,13,${(0.14 + rand() * 0.16).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createHorizonSilhouetteTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.moveTo(0, h);
    // Gentle rolling observatory mountain horizon that wraps seamlessly
    for (let x = 0; x <= w; x += 2) {
      const t = (x / w) * Math.PI * 2;
      const ridge =
        Math.sin(t * 3) * 14 +
        Math.sin(t * 7 + 1.2) * 9 +
        Math.cos(t * 13 + 0.4) * 5 +
        Math.sin(t * 23) * 2.5;
      const y = 76 - ridge;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, 44, 0, h);
    grad.addColorStop(0, '#0B101E');
    grad.addColorStop(0.28, '#060911');
    grad.addColorStop(1, '#020307');
    ctx.fillStyle = grad;
    ctx.fill();

    // Very faint crisp gold-blue atmospheric rim highlight along horizon ridge
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const t = (x / w) * Math.PI * 2;
      const ridge =
        Math.sin(t * 3) * 14 +
        Math.sin(t * 7 + 1.2) * 9 +
        Math.cos(t * 13 + 0.4) * 5 +
        Math.sin(t * 23) * 2.5;
      const y = 76 - ridge;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(212,175,106,0.22)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function Sky3DView({
  prefs,
  initialFocusId = null,
  onConsumeInitialFocus,
  onAskAssistant,
}: Sky3DViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hourOffset, setHourOffset] = useState(0);
  const [showLines, setShowLines] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showMilkyWay, setShowMilkyWay] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialFocusId);
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);

  // Live camera steering refs (yaw in deg where 0=N, 90=E, 180=S, 270=W; pitch in deg -12..90)
  const yawRef = useRef(DEFAULT_YAW_DEG);
  const pitchRef = useRef(DEFAULT_PITCH_DEG);
  const targetYawRef = useRef<number | null>(null);
  const targetPitchRef = useRef<number | null>(null);
  const fovRef = useRef(DEFAULT_FOV);
  const targetFovRef = useRef<number | null>(null);

  const optionsRef = useRef({ showLines, showLabels, showMilkyWay, showGrid });
  useEffect(() => {
    optionsRef.current = { showLines, showLabels, showMilkyWay, showGrid };
  }, [showLines, showLabels, showMilkyWay, showGrid]);

  const viewDate = useMemo(() => {
    const d = new Date();
    d.setTime(d.getTime() + hourOffset * 3600 * 1000);
    return d;
  }, [hourOffset]);

  const skyObjects = useMemo(
    () => computeSkyMapObjects(prefs.latitude, prefs.longitude, viewDate),
    [prefs.latitude, prefs.longitude, viewDate]
  );

  const skyMeta = useMemo(
    () => computeSkyTonight(prefs.latitude, prefs.longitude, viewDate),
    [prefs.latitude, prefs.longitude, viewDate]
  );

  const sunAltitudeDeg = useMemo(() => {
    const sun = skyObjects.find((o) => o.type === 'sun');
    return sun ? sun.altitudeDeg : -30;
  }, [skyObjects]);

  const objectById = useMemo(() => {
    const m = new Map<string, SkyMapObject>();
    for (const o of skyObjects) m.set(o.id, o);
    return m;
  }, [skyObjects]);

  const selectedObj = selectedId ? objectById.get(selectedId) ?? null : null;

  const searchSuggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return skyObjects
        .filter((o) =>
          ['moon', 'jupiter', 'saturn', 'mars', 'venus', 'sirius', 'polaris', 'betelgeuse'].includes(o.id)
        )
        .slice(0, 7);
    }
    return skyObjects
      .filter(
        (o) =>
          o.name.toLowerCase().includes(q) ||
          o.constellation.toLowerCase().includes(q) ||
          o.type.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [skyObjects, search]);

  const aboveHorizonQuick = useMemo(
    () =>
      skyObjects
        .filter((o) => o.altitudeDeg >= 0 && (o.type === 'moon' || o.type === 'planet'))
        .slice(0, 5),
    [skyObjects]
  );

  const slewToObject = (obj: SkyMapObject) => {
    targetYawRef.current = obj.azimuthDeg;
    targetPitchRef.current = Math.max(-4, Math.min(88, obj.altitudeDeg));
    targetFovRef.current = obj.type === 'moon' || obj.type === 'planet' ? 40 : 48;
  };

  const handleSelectObject = (id: string) => {
    const obj = objectById.get(id);
    setSelectedId(id);
    setShowMoreDetails(false);
    setSearch('');
    setSearchOpen(false);
    if (obj) slewToObject(obj);
  };

  const handleLookDirection = (azDeg: number, pitchDeg = 18) => {
    targetYawRef.current = azDeg;
    targetPitchRef.current = pitchDeg;
    targetFovRef.current = DEFAULT_FOV;
  };

  const handleResetView = () => {
    setSelectedId(null);
    setShowMoreDetails(false);
    targetYawRef.current = DEFAULT_YAW_DEG;
    targetPitchRef.current = DEFAULT_PITCH_DEG;
    targetFovRef.current = DEFAULT_FOV;
  };

  useEffect(() => {
    if (initialFocusId) {
      const obj = objectById.get(initialFocusId);
      setSelectedId(initialFocusId);
      setShowMoreDetails(false);
      if (obj) slewToObject(obj);
      onConsumeInitialFocus?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFocusId]);

  // Ref holding latest calculated data so Three.js loop stays smoothly mounted across slider changes
  const skyDataRef = useRef({
    skyObjects,
    viewDate,
    lat: prefs.latitude,
    lon: prefs.longitude,
    sunAltitudeDeg,
    selectedId,
    moonPhaseAngleDeg: skyMeta.moonPhaseAngleDeg,
  });
  useEffect(() => {
    skyDataRef.current = {
      skyObjects,
      viewDate,
      lat: prefs.latitude,
      lon: prefs.longitude,
      sunAltitudeDeg,
      selectedId,
      moonPhaseAngleDeg: skyMeta.moonPhaseAngleDeg,
    };
  }, [skyObjects, viewDate, prefs.latitude, prefs.longitude, sunAltitudeDeg, selectedId, skyMeta.moonPhaseAngleDeg]);

  // Mount Three.js 3D Celestial Sphere
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const disposables: Array<{ dispose: () => void }> = [];
    const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReduced = mqReduced.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      prefersReduced = e.matches;
    };
    mqReduced.addEventListener('change', onMotionChange);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('Your browser or device could not start the 3D Sky WebGL view.');
      mqReduced.removeEventListener('change', onMotionChange);
      return;
    }

    const isSoftwareGl = detectSoftwareGl(renderer);
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 580;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(DEFAULT_FOV, width / height, 0.2, 400);
    camera.position.set(0, 0, 0);

    // 1. Dynamic Sky Backdrop Dome (shifts from deep midnight to twilight/daylight based on real Sun altitude)
    const skyDomeGeo = new THREE.SphereGeometry(220, 36, 24);
    const skyUniforms = {
      uZenithColor: { value: new THREE.Color('#04060D') },
      uHorizonColor: { value: new THREE.Color('#0C1329') },
      uGroundColor: { value: new THREE.Color('#03050A') },
    };
    const skyDomeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        varying vec3 vWorldPos;
        void main() {
          float y = vWorldPos.y;
          vec3 col = y >= 0.0
            ? mix(uHorizonColor, uZenithColor, pow(clamp(y, 0.0, 1.0), 0.58))
            : mix(uHorizonColor * 0.65, uGroundColor, clamp(-y * 4.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
    scene.add(skyDome);
    disposables.push(skyDomeGeo, skyDomeMat);

    // 2. Rotating Celestial Sphere Group (aligned accurately to real sidereal time + latitude!)
    const celestialGroup = new THREE.Group();
    scene.add(celestialGroup);

    const starSprite = createStarSpriteTexture();
    disposables.push(starSprite);

    // Deep-sky ambient starfield on true celestial sphere (RA/Dec)
    const bgStarCount = isSoftwareGl ? 900 : 2100;
    const bgPos = new Float32Array(bgStarCount * 3);
    const bgCol = new Float32Array(bgStarCount * 3);
    let seed = 8821;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const rField = DOME_RADIUS + 4;
    for (let i = 0; i < bgStarCount; i++) {
      const ra = rand() * Math.PI * 2;
      const dec = Math.asin(2 * rand() - 1);
      bgPos[i * 3] = rField * Math.cos(dec) * Math.cos(ra);
      bgPos[i * 3 + 1] = rField * Math.cos(dec) * Math.sin(ra);
      bgPos[i * 3 + 2] = rField * Math.sin(dec);

      const temp = rand();
      const color = new THREE.Color(
        temp < 0.14 ? '#FFD8B0' : temp < 0.34 ? '#CFE0FF' : '#F4F7FF'
      );
      const b = 0.28 + Math.pow(rand(), 2.2) * 0.72;
      bgCol[i * 3] = color.r * b;
      bgCol[i * 3 + 1] = color.g * b;
      bgCol[i * 3 + 2] = color.b * b;
    }
    const bgStarGeo = new THREE.BufferGeometry();
    bgStarGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
    bgStarGeo.setAttribute('color', new THREE.BufferAttribute(bgCol, 3));
    const bgStarMat = new THREE.PointsMaterial({
      size: 1.5,
      map: starSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const bgStars = new THREE.Points(bgStarGeo, bgStarMat);
    celestialGroup.add(bgStars);
    disposables.push(bgStarGeo, bgStarMat);

    // Real Milky Way Galactic Band + Dense Galactic Star Cloud (aligned to Galactic North Pole!)
    // Galactic North Pole (J2000): RA = 12.857h (192.86°), Dec = +27.128°
    const milkyWayGroup = new THREE.Group();
    const gnpRa = (192.8595 * Math.PI) / 180;
    const gnpDec = (27.1283 * Math.PI) / 180;
    const gnpVec = new THREE.Vector3(
      Math.cos(gnpDec) * Math.cos(gnpRa),
      Math.cos(gnpDec) * Math.sin(gnpRa),
      Math.sin(gnpDec)
    ).normalize();
    const bandQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      gnpVec
    );
    milkyWayGroup.quaternion.copy(bandQuat);

    const mwTex = createMilkyWayBandTexture();
    const mwGeo = new THREE.CylinderGeometry(DOME_RADIUS + 6, DOME_RADIUS + 6, 62, 64, 1, true);
    const mwMat = new THREE.MeshBasicMaterial({
      map: mwTex,
      transparent: true,
      opacity: 0.92,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mwRibbon = new THREE.Mesh(mwGeo, mwMat);
    milkyWayGroup.add(mwRibbon);

    // Fine faint Milky Way star dust clustered along galactic plane
    const mwStarCount = isSoftwareGl ? 380 : 920;
    const mwPos = new Float32Array(mwStarCount * 3);
    const mwCol = new Float32Array(mwStarCount * 3);
    for (let i = 0; i < mwStarCount; i++) {
      const ang = rand() * Math.PI * 2;
      const elev = (rand() - 0.5 + (rand() - 0.5)) * 18;
      const r = DOME_RADIUS + 5.2;
      mwPos[i * 3] = r * Math.cos(ang);
      mwPos[i * 3 + 1] = elev;
      mwPos[i * 3 + 2] = r * Math.sin(ang);
      const col = new THREE.Color(rand() > 0.45 ? '#D8D4F2' : '#EFE2D2');
      const br = 0.25 + rand() * 0.55;
      mwCol[i * 3] = col.r * br;
      mwCol[i * 3 + 1] = col.g * br;
      mwCol[i * 3 + 2] = col.b * br;
    }
    const mwStarGeo = new THREE.BufferGeometry();
    mwStarGeo.setAttribute('position', new THREE.BufferAttribute(mwPos, 3));
    mwStarGeo.setAttribute('color', new THREE.BufferAttribute(mwCol, 3));
    const mwStarMat = new THREE.PointsMaterial({
      size: 1.35,
      map: starSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    milkyWayGroup.add(new THREE.Points(mwStarGeo, mwStarMat));
    celestialGroup.add(milkyWayGroup);
    disposables.push(mwTex, mwGeo, mwMat, mwStarGeo, mwStarMat);

    // 3. Alt-Az Coordinate Grid Group (subtle arcs every 30° altitude + cardinal meridians)
    const gridGroup = new THREE.Group();
    const gridMat = new THREE.LineBasicMaterial({
      color: '#7E8EC2',
      transparent: true,
      opacity: 0.2,
    });
    disposables.push(gridMat);
    for (const alt of [15, 30, 45, 60, 75]) {
      const pts: THREE.Vector3[] = [];
      for (let az = 0; az <= 360; az += 6) {
        pts.push(altAzToVec3(alt, az, DOME_RADIUS - 0.5));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      gridGroup.add(new THREE.Line(g, gridMat));
      disposables.push(g);
    }
    for (let az = 0; az < 360; az += 45) {
      const pts: THREE.Vector3[] = [];
      for (let alt = 0; alt <= 90; alt += 5) {
        pts.push(altAzToVec3(alt, az, DOME_RADIUS - 0.5));
      }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      gridGroup.add(new THREE.Line(g, gridMat));
      disposables.push(g);
    }
    gridGroup.visible = optionsRef.current.showGrid;
    scene.add(gridGroup);

    // 4. Constellation Lines Group (updated live when viewDate shifts)
    const linesGroup = new THREE.Group();
    const lineMat = new THREE.LineBasicMaterial({
      color: '#B8B3E6',
      transparent: true,
      opacity: 0.48,
    });
    disposables.push(lineMat);
    scene.add(linesGroup);

    // 5. Catalog Bright Stars, Planets, Moon, Sun (updated live)
    const objectsGroup = new THREE.Group();
    scene.add(objectsGroup);

    const hitGeo = new THREE.SphereGeometry(1, 10, 8);
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const glowTex = createSoftGlowTexture(
      'rgba(255,255,255,0.95)',
      'rgba(255,255,255,0.34)',
      'rgba(255,255,255,0)'
    );
    const selRingGeo = new THREE.RingGeometry(1.15, 1.32, 36);
    const selRingMat = new THREE.MeshBasicMaterial({
      color: '#D4AF6A',
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const selRing = new THREE.Mesh(selRingGeo, selRingMat);
    selRing.visible = false;
    scene.add(selRing);
    disposables.push(hitGeo, hitMat, glowTex, selRingGeo, selRingMat);

    // 6. Grounded Observatory Horizon Silhouette Ring
    const horizonTex = createHorizonSilhouetteTexture();
    const horizonGeo = new THREE.CylinderGeometry(DOME_RADIUS - 3.5, DOME_RADIUS - 3.5, 22, 64, 1, true);
    const horizonMat = new THREE.MeshBasicMaterial({
      map: horizonTex,
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
    horizonMesh.position.y = -3.8;
    scene.add(horizonMesh);

    // Subtle ground fill circle below horizon so looking down stays grounded
    const groundGeo = new THREE.CircleGeometry(DOME_RADIUS - 3.4, 48);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshBasicMaterial({ color: '#03050A' });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = -13;
    scene.add(groundMesh);
    disposables.push(horizonTex, horizonGeo, horizonMat, groundGeo, groundMat);

    // Helper: rebuild live catalog objects + constellation lines when time/location changes
    interface DynamicObjEntry {
      obj: SkyMapObject;
      sprite: THREE.Sprite;
      hit: THREE.Mesh;
      baseScale: number;
      phase: number;
    }
    let dynamicEntries: DynamicObjEntry[] = [];
    let constellationAnchors: Array<{ name: string; pos: THREE.Vector3 }> = [];
    let hitTargets: THREE.Mesh[] = [];
    let localDisposables: Array<{ dispose: () => void }> = [];

    const clearDynamic = () => {
      for (const child of [...objectsGroup.children]) objectsGroup.remove(child);
      for (const child of [...linesGroup.children]) linesGroup.remove(child);
      for (const d of localDisposables) d.dispose();
      localDisposables = [];
      dynamicEntries = [];
      constellationAnchors = [];
      hitTargets = [];
    };

    const rebuildSkyBodies = () => {
      clearDynamic();
      const { skyObjects: currentObjects, viewDate: d, lat, lon } = skyDataRef.current;

      // Align entire celestial sphere + Milky Way accurately to observer's real sky!
      const observer = new Astronomy.Observer(lat, lon, 0);
      const eqMat = buildEquatorialToHorizonMatrix(d, observer);
      celestialGroup.matrixAutoUpdate = false;
      celestialGroup.matrix.copy(eqMat);
      celestialGroup.matrixWorldNeedsUpdate = true;

      const byId = new Map<string, SkyMapObject>();
      currentObjects.forEach((o, idx) => {
        byId.set(o.id, o);
        const pos = altAzToVec3(o.altitudeDeg, o.azimuthDeg, DOME_RADIUS - 2);
        const mag = o.magnitude ?? 2;
        const isSun = o.type === 'sun';
        const isMoon = o.type === 'moon';
        const isPlanet = o.type === 'planet';

        const baseScale = isSun
          ? 16
          : isMoon
            ? 10.5
            : isPlanet
              ? 6.4
              : Math.max(2.6, Math.min(5.6, 5.2 - mag * 0.72));

        const sMat = new THREE.SpriteMaterial({
          map: glowTex,
          color: o.color,
          transparent: true,
          opacity: isSun ? 0.98 : isMoon ? 0.96 : isPlanet ? 0.95 : 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const sprite = new THREE.Sprite(sMat);
        sprite.position.copy(pos);
        sprite.scale.set(baseScale, baseScale, 1);
        objectsGroup.add(sprite);
        localDisposables.push(sMat);

        // Generous invisible tap target
        const hit = new THREE.Mesh(hitGeo, hitMat);
        hit.position.copy(pos);
        hit.scale.setScalar(isSun || isMoon ? 7.5 : isPlanet ? 6.2 : 4.8);
        hit.userData = { skyObjectId: o.id };
        objectsGroup.add(hit);
        hitTargets.push(hit);

        dynamicEntries.push({ obj: o, sprite, hit, baseScale, phase: idx * 0.87 });
      });

      // Build live constellation stick lines & center anchors
      for (const group of CONSTELLATION_LINES) {
        const sum = new THREE.Vector3();
        let count = 0;
        for (const [aId, bId] of group.segments) {
          const a = byId.get(aId);
          const b = byId.get(bId);
          if (!a || !b || (a.altitudeDeg < -10 && b.altitudeDeg < -10)) continue;
          const p1 = altAzToVec3(a.altitudeDeg, a.azimuthDeg, DOME_RADIUS - 1.5);
          const p2 = altAzToVec3(b.altitudeDeg, b.azimuthDeg, DOME_RADIUS - 1.5);
          const g = new THREE.BufferGeometry().setFromPoints([p1, p2]);
          linesGroup.add(new THREE.Line(g, lineMat));
          localDisposables.push(g);
          sum.add(p1).add(p2);
          count += 2;
        }
        if (count > 0) {
          sum.divideScalar(count);
          constellationAnchors.push({ name: group.name, pos: sum });
        }
      }
    };

    let lastBuildStamp = '';

    // Smooth Drag-to-Look + Pinch/Wheel Zoom Controls
    let isDragging = false;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let lastPtrX = 0;
    let lastPtrY = 0;
    const activePointers = new Map<number, { x: number; y: number }>();
    let lastPinchDist: number | null = null;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        isDragging = true;
        pointerStartX = e.clientX;
        pointerStartY = e.clientY;
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
      targetYawRef.current = null;
      targetPitchRef.current = null;
      targetFovRef.current = null;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2 && lastPinchDist !== null) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const delta = lastPinchDist - dist;
        lastPinchDist = dist;
        fovRef.current = THREE.MathUtils.clamp(fovRef.current + delta * 0.14, MIN_FOV, MAX_FOV);
        return;
      }

      if (!isDragging) return;
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;

      const sensitivity = (fovRef.current / DEFAULT_FOV) * 0.22;
      yawRef.current = (yawRef.current - dx * sensitivity + 360) % 360;
      pitchRef.current = THREE.MathUtils.clamp(pitchRef.current + dy * sensitivity, -12, 89);
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY);
      const wasSingle = activePointers.size === 1;
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = null;
      if (activePointers.size === 0) isDragging = false;

      if (wasSingle && moved < 7) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(hitTargets, false);
        if (hits.length > 0) {
          const id = hits[0].object.userData.skyObjectId as string | undefined;
          if (id) {
            setSelectedId(id);
            setShowMoreDetails(false);
            const found = skyDataRef.current.skyObjects.find((o) => o.id === id);
            if (found) {
              targetYawRef.current = found.azimuthDeg;
              targetPitchRef.current = Math.max(-4, Math.min(88, found.altitudeDeg));
              targetFovRef.current = found.type === 'moon' || found.type === 'planet' ? 40 : 48;
            }
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetFovRef.current = null;
      fovRef.current = THREE.MathUtils.clamp(fovRef.current + e.deltaY * 0.03, MIN_FOV, MAX_FOV);
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextW = Math.max(260, entry.contentRect.width);
      const nextH = Math.max(380, entry.contentRect.height);
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
    });
    resizeObserver.observe(container);

    const cardinals = [
      { id: 'dir-n', text: 'N', az: 0 },
      { id: 'dir-ne', text: 'NE', az: 45 },
      { id: 'dir-e', text: 'E', az: 90 },
      { id: 'dir-se', text: 'SE', az: 135 },
      { id: 'dir-s', text: 'S', az: 180 },
      { id: 'dir-sw', text: 'SW', az: 225 },
      { id: 'dir-w', text: 'W', az: 270 },
      { id: 'dir-nw', text: 'NW', az: 315 },
    ];

    let rafId = 0;
    let lastTime = performance.now();
    let lastLabelSync = 0;
    const tempVec = new THREE.Vector3();

    const shortestAngleDelta = (from: number, to: number) => ((to - from + 540) % 360) - 180;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const data = skyDataRef.current;
      const stamp = `${data.viewDate.getTime()}_${data.lat.toFixed(2)}_${data.lon.toFixed(2)}`;
      if (stamp !== lastBuildStamp) {
        lastBuildStamp = stamp;
        rebuildSkyBodies();
      }

      // Sync visibility toggles
      const opts = optionsRef.current;
      linesGroup.visible = opts.showLines;
      milkyWayGroup.visible = opts.showMilkyWay;
      gridGroup.visible = opts.showGrid;

      // Dynamic atmosphere color from real Sun altitude
      const sunAlt = data.sunAltitudeDeg;
      const twilightFactor = THREE.MathUtils.clamp((sunAlt + 18) / 24, 0, 1);
      const dayFactor = THREE.MathUtils.clamp((sunAlt + 2) / 16, 0, 1);
      skyUniforms.uZenithColor.value
        .set('#04060D')
        .lerp(new THREE.Color('#0E1E40'), twilightFactor * 0.65)
        .lerp(new THREE.Color('#275599'), dayFactor * 0.72);
      skyUniforms.uHorizonColor.value
        .set('#0D142B')
        .lerp(new THREE.Color('#3F3047'), twilightFactor * 0.65)
        .lerp(new THREE.Color('#6D92C4'), dayFactor * 0.72);

      const starNightOpacity = THREE.MathUtils.clamp(1 - dayFactor * 0.88, 0.14, 1);
      bgStarMat.opacity = starNightOpacity * 0.92;
      mwMat.opacity = starNightOpacity * 0.9;
      mwStarMat.opacity = starNightOpacity * 0.82;

      // Smooth damped camera slew when tapping an object or compass button
      if (targetYawRef.current !== null && targetPitchRef.current !== null) {
        const deltaYaw = shortestAngleDelta(yawRef.current, targetYawRef.current);
        if (prefersReduced) {
          yawRef.current = targetYawRef.current;
          pitchRef.current = targetPitchRef.current;
          if (targetFovRef.current !== null) fovRef.current = targetFovRef.current;
          targetYawRef.current = null;
          targetPitchRef.current = null;
          targetFovRef.current = null;
        } else {
          yawRef.current = (yawRef.current + deltaYaw * Math.min(1, dt * 6.5) + 360) % 360;
          pitchRef.current = THREE.MathUtils.damp(pitchRef.current, targetPitchRef.current, 6.5, dt);
          if (targetFovRef.current !== null) {
            fovRef.current = THREE.MathUtils.damp(fovRef.current, targetFovRef.current, 6.5, dt);
          }
          if (
            Math.abs(deltaYaw) < 0.2 &&
            Math.abs(pitchRef.current - targetPitchRef.current) < 0.2
          ) {
            targetYawRef.current = null;
            targetPitchRef.current = null;
            targetFovRef.current = null;
          }
        }
      }

      if (Math.abs(camera.fov - fovRef.current) > 0.02) {
        camera.fov = fovRef.current;
        camera.updateProjectionMatrix();
      }

      const lookDir = altAzToVec3(pitchRef.current, yawRef.current, 100);
      camera.lookAt(lookDir);

      // Subtle star twinkle & selection reticle
      let selEntry: DynamicObjEntry | undefined;
      for (const entry of dynamicEntries) {
        if (entry.obj.id === data.selectedId) selEntry = entry;
        if (!prefersReduced && entry.obj.type === 'star') {
          const twinkle = 0.88 + Math.sin(now * 0.0022 + entry.phase) * 0.14;
          entry.sprite.scale.set(entry.baseScale * twinkle, entry.baseScale * twinkle, 1);
        }
      }
      if (selEntry) {
        selRing.visible = true;
        selRing.position.copy(selEntry.sprite.position);
        const s = selEntry.baseScale * 0.65;
        selRing.scale.set(s, s, 1);
        selRing.lookAt(0, 0, 0);
      } else {
        selRing.visible = false;
      }

      renderer.render(scene, camera);

      // Project crisp HTML labels (~20fps max)
      if (now - lastLabelSync > 50) {
        lastLabelSync = now;
        const cw = dom.clientWidth;
        const ch = dom.clientHeight;
        const next: ProjectedLabel[] = [];

        const projectVec = (v: THREE.Vector3) => {
          tempVec.copy(v).project(camera);
          return {
            x: (tempVec.x * 0.5 + 0.5) * cw,
            y: (-tempVec.y * 0.5 + 0.5) * ch,
            visible: tempVec.z > -1 && tempVec.z < 1,
          };
        };

        // Cardinal compass markers on horizon
        for (const c of cardinals) {
          const p = projectVec(altAzToVec3(0.8, c.az, DOME_RADIUS - 4.2));
          if (p.visible && p.x > -20 && p.x < cw + 20 && p.y > -20 && p.y < ch + 20) {
            next.push({
              id: c.id,
              text: c.text,
              x: p.x,
              y: p.y,
              visible: true,
              kind: 'cardinal',
            });
          }
        }

        if (opts.showLabels) {
          // Constellations
          if (opts.showLines) {
            for (const c of constellationAnchors) {
              const p = projectVec(c.pos);
              if (p.visible && p.x > 0 && p.x < cw && p.y > 0 && p.y < ch) {
                next.push({
                  id: `const-${c.name}`,
                  text: c.name,
                  x: p.x,
                  y: p.y,
                  visible: true,
                  kind: 'constellation',
                });
              }
            }
          }

          // Planets, Moon, Sun, and bright stars
          for (const entry of dynamicEntries) {
            const o = entry.obj;
            if (o.altitudeDeg < -2) continue;
            const isMajor = o.type === 'moon' || o.type === 'sun' || o.type === 'planet';
            const isSelected = o.id === data.selectedId;
            if (!isMajor && !isSelected && (o.magnitude ?? 9) > 1.75) continue;

            const p = projectVec(entry.sprite.position);
            if (p.visible && p.x > 0 && p.x < cw && p.y > 0 && p.y < ch) {
              next.push({
                id: o.id,
                text: o.name,
                x: p.x,
                y: p.y - (isMajor ? 14 : 9),
                visible: true,
                kind: o.type,
              });
            }
          }
        }

        setLabels(next);
      }
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      mqReduced.removeEventListener('change', onMotionChange);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      clearDynamic();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, []);

  const getBestTimeForObject = (obj: SkyMapObject): string => {
    if (obj.type === 'moon') {
      const s = skyMeta.moonsetIso ? formatLocalTime(skyMeta.moonsetIso, prefs.timezone) : null;
      const r = skyMeta.moonriseIso ? formatLocalTime(skyMeta.moonriseIso, prefs.timezone) : null;
      if (obj.altitudeDeg >= 0) return s ? `Visible until around ${s}` : 'Visible right now';
      return r ? `Rises around ${r}` : 'Slide the time bar to check when it rises';
    }
    if (obj.type === 'planet') {
      const m = skyMeta.visiblePlanets.find((p) => p.name.toLowerCase() === obj.name.toLowerCase());
      if (m) {
        const s = m.setIso ? formatLocalTime(m.setIso, prefs.timezone) : null;
        const r = m.riseIso ? formatLocalTime(m.riseIso, prefs.timezone) : null;
        if (obj.altitudeDeg >= 0) return s ? `Visible until around ${s}` : 'Visible right now';
        return r ? `Rises around ${r}` : 'Below the horizon at this hour';
      }
    }
    return obj.altitudeDeg >= 0
      ? 'Above the horizon now — best in a dark sky after dusk'
      : 'Below the horizon at this hour';
  };

  return (
    <div className="relative flex-1 w-full flex flex-col">
      {/* Compact control row above the 3D sky viewport */}
      <div className="max-w-[1400px] w-full mx-auto px-5 md:px-10 pb-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#A9B2C7]">
            {prefs.locationName} · {formatLocalDateTime(viewDate.toISOString(), prefs.timezone)}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHourOffset(0)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full border border-white/[0.16] hover:border-[#D4AF6A] text-xs font-medium text-white transition-colors"
            >
              <Clock className="w-3.5 h-3.5 text-[#D4AF6A]" />
              <span>Now</span>
            </button>
            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full border border-white/[0.16] hover:border-[#D4AF6A] text-xs font-medium text-white transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#D4AF6A]" />
              <span>Reset view</span>
            </button>
          </div>
        </div>

        {/* Search + toggles */}
        <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-6">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#98A1B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => window.setTimeout(() => setSearchOpen(false), 180)}
              onChange={(e) => {
                setSearch(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Find Moon, Orion, Sirius, Jupiter…"
              aria-label="Search the 3D sky"
              className="w-full bg-[#0A0F1A] border border-white/[0.16] focus:border-[#D4AF6A] rounded-full pl-10 pr-4 min-h-[42px] text-sm text-white placeholder:text-[#778096] outline-none"
            />
            {searchOpen ? (
              <div className="absolute left-0 right-0 top-full mt-1.5 bg-[#090D16] border border-white/[0.16] rounded-xl divide-y divide-white/[0.08] max-h-64 overflow-y-auto z-30 shadow-2xl">
                {searchSuggestions.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-[#98A1B8]">
                    No match found. Try “Moon”, “Mars”, “Sirius”, or “Orion”.
                  </p>
                ) : (
                  searchSuggestions.map((obj) => (
                    <button
                      key={obj.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectObject(obj.id)}
                      className="w-full px-4 min-h-[44px] text-left flex items-center justify-between gap-3 text-sm text-white hover:bg-white/[0.06]"
                    >
                      <span>{obj.name}</span>
                      <span className="text-[11px] text-[#A9B2C7]">
                        {obj.altitudeDeg >= 0
                          ? describeWhereToLook(obj.altitudeDeg, obj.azimuthDeg)
                          : 'Below horizon'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
            {[
              { label: 'Constellations', active: showLines, toggle: () => setShowLines((s) => !s) },
              { label: 'Milky Way', active: showMilkyWay, toggle: () => setShowMilkyWay((s) => !s) },
              { label: 'Labels', active: showLabels, toggle: () => setShowLabels((s) => !s) },
              { label: 'Sky grid', active: showGrid, toggle: () => setShowGrid((s) => !s) },
            ].map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={t.toggle}
                className={`min-h-[36px] px-1 border-b-2 transition-colors ${
                  t.active
                    ? 'border-[#D4AF6A] text-white font-medium'
                    : 'border-transparent text-[#98A1B8] hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main 3D Planetarium Stage */}
      <div className="relative flex-1 w-full min-h-[540px] md:min-h-[640px] border-t border-white/[0.06] overflow-hidden bg-[#04060D]">
        {webglError ? (
          <div className="max-w-lg mx-auto px-6 py-24 text-center space-y-3">
            <h2 className="font-serif text-3xl text-white">3D Sky unavailable</h2>
            <p className="text-sm text-[#B2B9CC] leading-relaxed">{webglError}</p>
          </div>
        ) : (
          <>
            {/* Empty container exclusively owned by Three.js WebGLRenderer */}
            <div
              ref={mountRef}
              className="absolute inset-0 w-full h-full touch-none cursor-grab active:cursor-grabbing"
              role="img"
              aria-label="Interactive 3D night sky planetarium showing real stars, constellations, the Milky Way, planets, and the Moon above your city. Drag to look around and pinch or scroll to zoom."
            />

            {/* Projected HTML labels (crisp, NO backdrop-blur over WebGL) */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              {labels.map((lbl) => {
                if (!lbl.visible) return null;
                const style = {
                  transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -50%)`,
                };
                if (lbl.kind === 'cardinal') {
                  return (
                    <span
                      key={lbl.id}
                      style={style}
                      className={`absolute top-0 left-0 text-sm font-bold tracking-[0.14em] ${
                        lbl.text === 'N' ? 'text-[#D4AF6A]' : 'text-[#DCE3F2]/85'
                      }`}
                    >
                      {lbl.text}
                    </span>
                  );
                }
                if (lbl.kind === 'constellation') {
                  return (
                    <span
                      key={lbl.id}
                      style={style}
                      className="absolute top-0 left-0 text-[11px] font-medium uppercase tracking-[0.2em] text-[#B8B3E6]/75"
                    >
                      {lbl.text}
                    </span>
                  );
                }
                const isMajor = lbl.kind === 'moon' || lbl.kind === 'planet' || lbl.kind === 'sun';
                const isSelected = selectedId === lbl.id;
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    onClick={() => handleSelectObject(lbl.id)}
                    style={{
                      transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -100%)`,
                    }}
                    className={`pointer-events-auto absolute top-0 left-0 px-1.5 py-0.5 rounded whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'text-xs font-semibold text-[#F8E0A3] bg-[#0B101D]/92 border border-[#D4AF6A]'
                        : isMajor
                          ? 'text-xs font-semibold text-white bg-[#060911]/65 hover:text-[#F8E0A3]'
                          : 'text-[11px] font-medium text-[#D6DEF0]/90 hover:text-white'
                    }`}
                  >
                    {lbl.text}
                  </button>
                );
              })}
            </div>

            {/* Subtle top-left sky hint (no blur) */}
            {!selectedObj && sunAltitudeDeg > -6 ? (
              <div className="pointer-events-none absolute top-4 left-4 z-10 px-3.5 py-2 rounded-full bg-[#090D16]/88 border border-[#D4AF6A]/40 text-xs text-[#F0D395]">
                {sunAltitudeDeg > 0
                  ? 'Daytime sky — slide time forward to watch stars appear'
                  : 'Twilight sky — stars brighten as the Sun dips lower'}
              </div>
            ) : null}
          </>
        )}

        {/* Selected Object Detail Sheet (solid dark rgba, NO backdrop-blur over WebGL) */}
        {selectedObj ? (
          <aside className="animate-skycast-rise-in absolute top-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-[330px] z-20 rounded-2xl bg-[#090D16]/96 border border-white/[0.16] overflow-hidden shadow-2xl">
            <div className="relative h-36 bg-[#05070B] flex items-center justify-center overflow-hidden">
              {selectedObj.type === 'moon' ? (
                <MoonPhaseGraphic phaseAngleDeg={skyMeta.moonPhaseAngleDeg} size={104} />
              ) : (
                <img
                  src={getObjectImageUrl(selectedObj.name, selectedObj.type)}
                  alt={selectedObj.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
              <button
                type="button"
                onClick={handleResetView}
                aria-label="Close card and reset sky view"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-[#05070B]/88 border border-white/[0.2] flex items-center justify-center text-white hover:border-[#D4AF6A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#D4AF6A]">
                  {selectedObj.type === 'star'
                    ? `Bright star · ${selectedObj.constellation}`
                    : selectedObj.type === 'moon'
                      ? `${skyMeta.moonPhaseName} · ${skyMeta.moonIlluminationPct}% lit`
                      : selectedObj.type}
                </p>
                <h2 className="font-serif text-3xl text-white leading-tight mt-0.5">
                  {selectedObj.name}
                </h2>
                <p className="text-sm text-[#D6DCEA] leading-relaxed mt-1.5">
                  {selectedObj.description}
                </p>
              </div>

              {selectedObj.type === 'sun' ? (
                <p className="p-3 rounded-xl bg-[#D4AF6A]/14 border border-[#D4AF6A]/40 text-xs text-[#F5DC9F] leading-relaxed">
                  Never look directly at the real Sun with your eyes, binoculars, or a telescope without ISO 12312-2 solar protection.
                </p>
              ) : null}

              {selectedObj.altitudeDeg < 0 ? (
                <p className="p-3 rounded-xl bg-white/[0.05] border border-white/[0.12] text-xs text-[#F0CC83]">
                  Currently below your horizon. Slide the time bar below to watch it rise.
                </p>
              ) : null}

              <dl className="space-y-2.5 text-sm">
                <div className="flex items-start gap-2.5">
                  <Compass className="w-4 h-4 text-[#D4AF6A] shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-[11px] text-[#98A1B8]">Where to look</dt>
                    <dd className="text-white font-medium">
                      {describeWhereToLook(selectedObj.altitudeDeg, selectedObj.azimuthDeg)}
                    </dd>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-[#B8B3E6] shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-[11px] text-[#98A1B8]">Best time</dt>
                    <dd className="text-[#E6EAF4] text-xs mt-0.5">
                      {getBestTimeForObject(selectedObj)}
                    </dd>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Eye className="w-4 h-4 text-[#98A1B8] shrink-0 mt-0.5" />
                  <div>
                    <dt className="text-[11px] text-[#98A1B8]">Equipment</dt>
                    <dd className="text-[#D6DCEA] text-xs mt-0.5">
                      {describeEquipmentNeeded(selectedObj.name, selectedObj.magnitude)}
                    </dd>
                  </div>
                </div>
              </dl>

              <button
                type="button"
                onClick={() =>
                  onAskAssistant(
                    `Tell me about ${selectedObj.name} (${selectedObj.type} in ${selectedObj.constellation}) in simple language and how to find it tonight (${describeWhereToLook(
                      selectedObj.altitudeDeg,
                      selectedObj.azimuthDeg
                    )}).`
                  )
                }
                className="w-full min-h-[44px] rounded-full bg-[#D4AF6A] hover:bg-[#E2C282] text-[#05070B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Ask AI about this</span>
              </button>

              <div className="pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setShowMoreDetails((p) => !p)}
                  className="w-full min-h-[34px] flex items-center justify-between text-xs font-medium text-[#B8B3E6] hover:text-white"
                >
                  <span>More details</span>
                  {showMoreDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showMoreDetails ? (
                  <dl className="mt-2 pt-2 border-t border-white/[0.06] space-y-1.5 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#8E98AF]">Brightness</dt>
                      <dd className="text-[#E6EAF4]">
                        {describePlainBrightness(selectedObj.magnitude)}
                        {selectedObj.magnitude !== null ? ` (mag ${selectedObj.magnitude.toFixed(2)})` : ''}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#8E98AF]">Altitude / Azimuth</dt>
                      <dd className="font-mono text-[#E6EAF4] tabular-nums">
                        {selectedObj.altitudeDeg.toFixed(1)}° / {Math.round(selectedObj.azimuthDeg)}°
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#8E98AF]">RA / Dec</dt>
                      <dd className="font-mono text-[#C7CDE0] tabular-nums">
                        {formatRa(selectedObj.raHours)} · {formatDec(selectedObj.decDeg)}
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </div>
            </div>
          </aside>
        ) : null}

        {/* Bottom Dock: Compass Quick Look + Time Slider (NO backdrop-blur over WebGL) */}
        <div className="absolute bottom-24 md:bottom-5 left-0 right-0 z-10 px-4 flex flex-col items-center gap-2.5 pointer-events-none">
          {/* Quick look directions & live objects above horizon */}
          <div className="pointer-events-auto max-w-full overflow-x-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#090D16]/94 border border-white/[0.14] shadow-xl">
            {[
              { label: 'N', az: 0, pitch: 20 },
              { label: 'E', az: 90, pitch: 20 },
              { label: 'S', az: 180, pitch: 22 },
              { label: 'W', az: 270, pitch: 20 },
              { label: 'Overhead', az: 180, pitch: 86 },
            ].map((dir) => (
              <button
                key={dir.label}
                type="button"
                onClick={() => handleLookDirection(dir.az, dir.pitch)}
                className="shrink-0 min-h-[34px] px-3 rounded-full text-xs font-medium text-[#E8ECF5] hover:bg-white/[0.1] hover:text-[#D4AF6A] transition-colors"
              >
                {dir.label}
              </button>
            ))}

            {aboveHorizonQuick.length > 0 ? (
              <span className="h-4 w-px bg-white/[0.14] mx-1 shrink-0" aria-hidden="true" />
            ) : null}

            {aboveHorizonQuick.map((obj) => (
              <button
                key={obj.id}
                type="button"
                onClick={() => handleSelectObject(obj.id)}
                className={`inline-flex items-center gap-1 shrink-0 min-h-[34px] px-3 rounded-full text-xs font-medium transition-colors ${
                  selectedId === obj.id
                    ? 'bg-[#D4AF6A] text-[#05070B]'
                    : 'text-[#F0CC83] hover:bg-[#D4AF6A]/15'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>{obj.name}</span>
              </button>
            ))}
          </div>

          {/* Time scrubber */}
          <div className="pointer-events-auto w-full max-w-md px-4 py-2.5 rounded-2xl bg-[#090D16]/94 border border-white/[0.14] shadow-xl flex items-center gap-3">
            <label htmlFor="sky3d-hour-slider" className="text-[11px] font-medium text-[#A9B2C7] whitespace-nowrap">
              Time
            </label>
            <input
              id="sky3d-hour-slider"
              type="range"
              min={-12}
              max={12}
              step={1}
              value={hourOffset}
              onChange={(e) => setHourOffset(Number(e.target.value))}
              className="flex-1 h-1.5 accent-[#D4AF6A] cursor-pointer"
            />
            <span className="text-[11px] font-medium text-[#D4AF6A] whitespace-nowrap min-w-[54px] text-right tabular-nums">
              {hourOffset === 0
                ? 'Now'
                : hourOffset > 0
                  ? `+${hourOffset}h`
                  : `${hourOffset}h`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
