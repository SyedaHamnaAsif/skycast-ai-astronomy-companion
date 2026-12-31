import { useEffect, useMemo, useRef, useState } from 'react';
import * as Astronomy from 'astronomy-engine';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MessageSquare, RotateCcw, X } from 'lucide-react';
import {
  createPlanetTexture,
  createRingTexture,
  createSoftGlowTexture,
  createStarSpriteTexture,
  createSunTexture,
} from '../lib/solarSystemTextures';

interface SolarSystemViewProps {
  onAskAssistant: (prompt: string) => void;
  embedded?: boolean;
}

interface PlanetSpec {
  id: string;
  name: string;
  body: Astronomy.Body;
  orbitRadius: number;
  visualRadius: number;
  axialTiltDeg: number;
  spinSpeed: number;
  orbitalPeriodLabel: string;
  ring?: 'saturn' | 'uranus';
  colorHex: string;
  summary: string;
  accentFact: string;
}

interface ComputedPlanet extends PlanetSpec {
  position: THREE.Vector3;
  sunDistanceAu: number;
  earthDistanceAu: number;
  eclipticLonDeg: number;
  eclipticLatDeg: number;
  magnitude: number | null;
}

interface ProjectedLabel {
  id: string;
  name: string;
  x: number;
  y: number;
  visible: boolean;
  color: string;
}

const PLANET_SPECS: PlanetSpec[] = [
  {
    id: 'mercury',
    name: 'Mercury',
    body: Astronomy.Body.Mercury,
    orbitRadius: 7.4,
    visualRadius: 0.42,
    axialTiltDeg: 0.03,
    spinSpeed: 0.08,
    orbitalPeriodLabel: '88 Earth days',
    colorHex: '#C7C1B8',
    summary: 'The smallest planet and closest world to the Sun, covered in ancient impact craters.',
    accentFact: 'Has almost no atmosphere, so temperatures swing wildly between day and night.',
  },
  {
    id: 'venus',
    name: 'Venus',
    body: Astronomy.Body.Venus,
    orbitRadius: 10.6,
    visualRadius: 0.68,
    axialTiltDeg: 177.4,
    spinSpeed: -0.05,
    orbitalPeriodLabel: '225 Earth days',
    colorHex: '#E8CC95',
    summary: 'Wrapped in thick reflective clouds, Venus is the brightest planet seen from Earth.',
    accentFact: 'Spins backwards compared to most planets, making the Sun rise in the west.',
  },
  {
    id: 'earth',
    name: 'Earth',
    body: Astronomy.Body.Earth,
    orbitRadius: 14.4,
    visualRadius: 0.74,
    axialTiltDeg: 23.4,
    spinSpeed: 0.24,
    orbitalPeriodLabel: '365.25 days',
    colorHex: '#63A8EE',
    summary: 'Our home planet — the only known world with liquid surface oceans and life.',
    accentFact: 'Its 23.4° tilt creates the changing seasons as we orbit the Sun.',
  },
  {
    id: 'mars',
    name: 'Mars',
    body: Astronomy.Body.Mars,
    orbitRadius: 18.6,
    visualRadius: 0.54,
    axialTiltDeg: 25.2,
    spinSpeed: 0.22,
    orbitalPeriodLabel: '687 Earth days',
    colorHex: '#DE7F59',
    summary: 'A cold desert world colored red by iron oxide dust across its surface.',
    accentFact: 'Home to Olympus Mons, the largest volcano in the Solar System.',
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    body: Astronomy.Body.Jupiter,
    orbitRadius: 25.0,
    visualRadius: 1.55,
    axialTiltDeg: 3.1,
    spinSpeed: 0.34,
    orbitalPeriodLabel: '11.9 Earth years',
    colorHex: '#DFBC94',
    summary: 'The largest planet — a giant world of swirling gas bands and massive storms.',
    accentFact: 'Rotates faster than any other planet, completing a day in under 10 hours.',
  },
  {
    id: 'saturn',
    name: 'Saturn',
    body: Astronomy.Body.Saturn,
    orbitRadius: 32.8,
    visualRadius: 1.28,
    axialTiltDeg: 26.7,
    spinSpeed: 0.3,
    orbitalPeriodLabel: '29.5 Earth years',
    ring: 'saturn',
    colorHex: '#E9D6A5',
    summary: 'Famous for its wide icy ring system stretching tens of thousands of kilometers.',
    accentFact: 'Its average density is lower than liquid water.',
  },
  {
    id: 'uranus',
    name: 'Uranus',
    body: Astronomy.Body.Uranus,
    orbitRadius: 40.0,
    visualRadius: 0.96,
    axialTiltDeg: 97.8,
    spinSpeed: -0.2,
    orbitalPeriodLabel: '84 Earth years',
    ring: 'uranus',
    colorHex: '#AEE1E8',
    summary: 'A pale cyan ice giant that rolls almost sideways around the Sun.',
    accentFact: 'Its faint rings orbit nearly vertically because of its extreme 98° tilt.',
  },
  {
    id: 'neptune',
    name: 'Neptune',
    body: Astronomy.Body.Neptune,
    orbitRadius: 46.6,
    visualRadius: 0.92,
    axialTiltDeg: 28.3,
    spinSpeed: 0.22,
    orbitalPeriodLabel: '165 Earth years',
    colorHex: '#638EF2',
    summary: 'The outermost major planet — a deep azure ice giant swept by supersonic winds.',
    accentFact: 'First planet discovered using mathematics before being seen through a telescope.',
  },
];

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 34, 62);
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);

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

export function SolarSystemView({ onAskAssistant, embedded = false }: SolarSystemViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);
  const [snapshotDate] = useState<Date>(() => new Date());
  const focusRequestRef = useRef<string | null>(null);
  const resetRequestRef = useRef<boolean>(false);

  const planets = useMemo<ComputedPlanet[]>(() => {
    return PLANET_SPECS.map((spec) => {
      const helio = Astronomy.HelioVector(spec.body, snapshotDate);
      const ecliptic = Astronomy.Ecliptic(helio);
      const lonRad = (ecliptic.elon * Math.PI) / 180;
      const latRad = (ecliptic.elat * Math.PI) / 180;
      const sunDistanceAu = helio.Length();

      // Place along compressed display orbit at TRUE real ecliptic longitude & inclination
      // Counter-clockwise when viewed from North (+Y)
      const r = spec.orbitRadius;
      const position = new THREE.Vector3(
        Math.cos(latRad) * Math.cos(lonRad) * r,
        Math.sin(latRad) * r * 1.4, // tiny visual lift preserves inclination without clipping
        -Math.cos(latRad) * Math.sin(lonRad) * r
      );

      let earthDistanceAu = 0;
      let magnitude: number | null = null;
      if (spec.id !== 'earth') {
        try {
          const illum = Astronomy.Illumination(spec.body, snapshotDate);
          earthDistanceAu = illum.geo_dist;
          magnitude = illum.mag;
        } catch {
          const geo = Astronomy.GeoVector(spec.body, snapshotDate, true);
          earthDistanceAu = geo.Length();
        }
      }

      return {
        ...spec,
        position,
        sunDistanceAu,
        earthDistanceAu,
        eclipticLonDeg: ecliptic.elon,
        eclipticLatDeg: ecliptic.elat,
        magnitude,
      };
    });
  }, [snapshotDate]);

  const selectedPlanet = useMemo(
    () => planets.find((p) => p.id === selectedId) ?? null,
    [planets, selectedId]
  );

  const formattedDate = useMemo(() => {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(snapshotDate);
  }, [snapshotDate]);

  const handleSelectPlanet = (id: string) => {
    setSelectedId(id);
    focusRequestRef.current = id;
  };

  const handleResetView = () => {
    setSelectedId(null);
    resetRequestRef.current = true;
  };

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
      setWebglError('Your browser or device could not start the 3D WebGL view.');
      mqReduced.removeEventListener('change', onMotionChange);
      return;
    }

    const isSoftwareGl = detectSoftwareGl(renderer);
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 560;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setClearColor('#04060B', 1);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy() || 1, 8);

    const scene = new THREE.Scene();

    // Subtle RoomEnvironment for balanced non-black dark sides on planets
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.28;
    roomEnv.dispose();
    pmrem.dispose();
    disposables.push(envTarget);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 420);
    camera.position.copy(DEFAULT_CAMERA_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 120;
    controls.target.copy(DEFAULT_TARGET);
    controls.update();

    // Cancel automatic camera glide as soon as user interacts
    let cameraGoalPos: THREE.Vector3 | null = null;
    let cameraGoalTarget: THREE.Vector3 | null = null;
    const cancelGlide = () => {
      cameraGoalPos = null;
      cameraGoalTarget = null;
    };
    controls.addEventListener('start', cancelGlide);

    // Lighting rig: warm solar center + subtle cool cosmic fill
    const sunLight = new THREE.PointLight('#FFF1D0', 220, 0, 1.35);
    sunLight.position.set(0, 0, 0);
    scene.add(sunLight);

    const hemiLight = new THREE.HemisphereLight('#B9C8FF', '#181A24', 0.48);
    scene.add(hemiLight);

    const ambient = new THREE.AmbientLight('#8994B8', 0.22);
    scene.add(ambient);

    // Deep background starfield using soft circular sprite
    const starCount = isSoftwareGl ? 700 : 1600;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    let seed = 4201;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < starCount; i++) {
      const dist = 125 + rand() * 145;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      starPositions[i * 3] = dist * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = dist * Math.cos(phi);
      starPositions[i * 3 + 2] = dist * Math.sin(phi) * Math.sin(theta);

      const tint = rand();
      const c = new THREE.Color(
        tint < 0.14 ? '#F5DFB6' : tint < 0.28 ? '#C9D6FF' : '#F4F6FF'
      );
      const brightness = 0.55 + rand() * 0.45;
      starColors[i * 3] = c.r * brightness;
      starColors[i * 3 + 1] = c.g * brightness;
      starColors[i * 3 + 2] = c.b * brightness;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starSprite = createStarSpriteTexture();
    const starMat = new THREE.PointsMaterial({
      size: 1.55,
      map: starSprite,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);
    disposables.push(starGeo, starSprite, starMat);

    // Sun core + layered corona glow sprites
    const sunGeo = new THREE.SphereGeometry(3.2, 48, 36);
    const sunTex = createSunTexture(maxAnisotropy);
    const sunMat = new THREE.MeshBasicMaterial({ map: sunTex });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    scene.add(sunMesh);
    disposables.push(sunGeo, sunTex, sunMat);

    const coronaInnerTex = createSoftGlowTexture(
      'rgba(255,244,205,0.92)',
      'rgba(255,196,105,0.44)',
      'rgba(212,135,52,0.08)'
    );
    const coronaMat = new THREE.SpriteMaterial({
      map: coronaInnerTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const coronaSprite = new THREE.Sprite(coronaMat);
    coronaSprite.scale.set(14.5, 14.5, 1);
    scene.add(coronaSprite);
    disposables.push(coronaInnerTex, coronaMat);

    // Planets, orbital rings, hit spheres, and selection rings
    const hitTargets: THREE.Mesh[] = [];
    const planetMeshes = new Map<string, THREE.Mesh>();
    const planetAnchors = new Map<string, THREE.Vector3>();
    const selectionRings = new Map<string, THREE.Mesh>();
    const orbitMaterialDefault = new THREE.LineBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.14,
    });
    const orbitMaterialActive = new THREE.LineBasicMaterial({
      color: '#D4AF6A',
      transparent: true,
      opacity: 0.52,
    });
    const orbitLines = new Map<string, THREE.LineLoop>();
    disposables.push(orbitMaterialDefault, orbitMaterialActive);

    const hitGeo = new THREE.SphereGeometry(1, 14, 12);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    disposables.push(hitGeo, hitMat);

    const selRingGeo = new THREE.RingGeometry(1.32, 1.44, 48);
    selRingGeo.rotateX(-Math.PI / 2);
    disposables.push(selRingGeo);

    for (const p of planets) {
      // Orbit ring on ecliptic XZ plane
      const segments = 128;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < segments; i++) {
        const ang = (i / segments) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(ang) * p.orbitRadius, 0, Math.sin(ang) * p.orbitRadius));
      }
      const oGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const oLine = new THREE.LineLoop(oGeo, orbitMaterialDefault);
      scene.add(oLine);
      orbitLines.set(p.id, oLine);
      disposables.push(oGeo);

      // Planet hierarchy group
      const group = new THREE.Group();
      group.position.copy(p.position);
      group.rotation.z = THREE.MathUtils.degToRad(p.axialTiltDeg);
      scene.add(group);
      planetAnchors.set(p.id, p.position);

      const sphereGeo = new THREE.SphereGeometry(p.visualRadius, 40, 32);
      const planetTex = createPlanetTexture(p.id, maxAnisotropy);
      const sphereMat = new THREE.MeshStandardMaterial({
        map: planetTex,
        roughness: p.id === 'earth' ? 0.62 : p.id === 'jupiter' || p.id === 'saturn' ? 0.86 : 0.9,
        metalness: 0.04,
      });
      const mesh = new THREE.Mesh(sphereGeo, sphereMat);
      mesh.userData = { planetId: p.id };
      group.add(mesh);
      planetMeshes.set(p.id, mesh);
      disposables.push(sphereGeo, planetTex, sphereMat);

      // Earth thin atmosphere rim glow
      if (p.id === 'earth') {
        const atmoGeo = new THREE.SphereGeometry(p.visualRadius * 1.07, 32, 24);
        const atmoMat = new THREE.MeshBasicMaterial({
          color: '#6BB4FF',
          transparent: true,
          opacity: 0.22,
          side: THREE.BackSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        group.add(new THREE.Mesh(atmoGeo, atmoMat));
        disposables.push(atmoGeo, atmoMat);
      }

      // Rings for Saturn and Uranus
      if (p.ring) {
        const inner = p.ring === 'saturn' ? p.visualRadius * 1.32 : p.visualRadius * 1.48;
        const outer = p.ring === 'saturn' ? p.visualRadius * 2.48 : p.visualRadius * 1.85;
        const rGeo = new THREE.RingGeometry(inner, outer, 72);
        // Remap UV radially so gradient texture runs from inner edge (0) to outer edge (1)
        const posAttr = rGeo.attributes.position;
        const uvAttr = rGeo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i);
          const vy = posAttr.getY(i);
          const dist = Math.hypot(vx, vy);
          const u = (dist - inner) / (outer - inner);
          uvAttr.setXY(i, u, 0.5);
        }
        rGeo.rotateX(-Math.PI / 2);

        const rTex = createRingTexture(p.ring);
        const rMat = new THREE.MeshStandardMaterial({
          map: rTex,
          transparent: true,
          opacity: p.ring === 'saturn' ? 0.94 : 0.65,
          roughness: 0.85,
          metalness: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const rMesh = new THREE.Mesh(rGeo, rMat);
        group.add(rMesh);
        disposables.push(rGeo, rTex, rMat);
      }

      // Generous invisible hit sphere for easy phone tapping
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      const hitScale = Math.max(p.visualRadius * 2.15, 2.1);
      hitMesh.scale.setScalar(hitScale);
      hitMesh.position.copy(p.position);
      hitMesh.userData = { planetId: p.id };
      scene.add(hitMesh);
      hitTargets.push(hitMesh);

      // Subtle gold selection ring
      const selMat = new THREE.MeshBasicMaterial({
        color: '#D4AF6A',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const selRing = new THREE.Mesh(selRingGeo, selMat);
      selRing.position.copy(p.position);
      selRing.scale.setScalar(p.ring === 'saturn' ? p.visualRadius * 1.95 : p.visualRadius * 1.3);
      selRing.visible = false;
      scene.add(selRing);
      selectionRings.set(p.id, selRing);
      disposables.push(selMat);
    }

    // Raycasting for tap/click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      // Ignore drags
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.planetId as string | undefined;
        if (pid) {
          setSelectedId(pid);
          focusRequestRef.current = pid;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Responsive sizing
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextW = Math.max(260, entry.contentRect.width);
      const nextH = Math.max(360, entry.contentRect.height);
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
    });
    resizeObserver.observe(container);

    // Animation loop
    let rafId = 0;
    let lastTime = performance.now();
    let lastLabelSync = 0;
    let activeHighlightId: string | null = null;
    const tempVec = new THREE.Vector3();

    const triggerFocus = (pid: string) => {
      const spec = planets.find((pl) => pl.id === pid);
      if (!spec) return;
      const target = spec.position.clone();
      const offsetDir = camera.position.clone().sub(target).normalize();
      if (!Number.isFinite(offsetDir.x) || offsetDir.lengthSq() < 0.01) {
        offsetDir.set(0.4, 0.5, 0.75).normalize();
      }
      const viewDist = Math.max(6.2, spec.visualRadius * (spec.ring === 'saturn' ? 6.2 : 5.4));
      cameraGoalTarget = target;
      cameraGoalPos = target
        .clone()
        .add(new THREE.Vector3(offsetDir.x * viewDist, Math.max(viewDist * 0.42, 2.5), offsetDir.z * viewDist));

      if (prefersReduced) {
        camera.position.copy(cameraGoalPos);
        controls.target.copy(cameraGoalTarget);
        cameraGoalPos = null;
        cameraGoalTarget = null;
      }

      activeHighlightId = pid;
      orbitLines.forEach((line, id) => {
        line.material = id === pid ? orbitMaterialActive : orbitMaterialDefault;
      });
      selectionRings.forEach((ring, id) => {
        ring.visible = id === pid;
      });
    };

    const triggerReset = () => {
      cameraGoalTarget = DEFAULT_TARGET.clone();
      cameraGoalPos = DEFAULT_CAMERA_POS.clone();
      if (prefersReduced) {
        camera.position.copy(cameraGoalPos);
        controls.target.copy(cameraGoalTarget);
        cameraGoalPos = null;
        cameraGoalTarget = null;
      }
      activeHighlightId = null;
      orbitLines.forEach((line) => {
        line.material = orbitMaterialDefault;
      });
      selectionRings.forEach((ring) => {
        ring.visible = false;
      });
    };

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (focusRequestRef.current) {
        const pid = focusRequestRef.current;
        focusRequestRef.current = null;
        triggerFocus(pid);
      }
      if (resetRequestRef.current) {
        resetRequestRef.current = false;
        triggerReset();
      }

      // Gentle motion respecting prefers-reduced-motion
      if (!prefersReduced) {
        sunMesh.rotation.y += dt * 0.04;
        const pulse = 14.2 + Math.sin(now * 0.0014) * 0.45;
        coronaSprite.scale.set(pulse, pulse, 1);

        for (const p of planets) {
          const m = planetMeshes.get(p.id);
          if (m) m.rotation.y += dt * p.spinSpeed;
        }
        if (activeHighlightId) {
          const ring = selectionRings.get(activeHighlightId);
          if (ring) ring.rotation.z += dt * 0.45;
        }
      }

      // Damped camera glide toward selected planet
      if (cameraGoalPos && cameraGoalTarget) {
        const lambda = 4.2;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraGoalPos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraGoalPos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraGoalPos.z, lambda, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraGoalTarget.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraGoalTarget.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraGoalTarget.z, lambda, dt);

        if (
          camera.position.distanceTo(cameraGoalPos) < 0.14 &&
          controls.target.distanceTo(cameraGoalTarget) < 0.08
        ) {
          cameraGoalPos = null;
          cameraGoalTarget = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      // Sync crisp projected HTML labels (~20fps max to stay silky on mobile)
      if (now - lastLabelSync > 50) {
        lastLabelSync = now;
        const cw = renderer.domElement.clientWidth;
        const ch = renderer.domElement.clientHeight;
        const nextLabels: ProjectedLabel[] = [];
        for (const p of planets) {
          const anchor = planetAnchors.get(p.id);
          if (!anchor) continue;
          tempVec.copy(anchor);
          tempVec.y += p.visualRadius + 0.95;
          tempVec.project(camera);
          const visible = tempVec.z < 1 && tempVec.z > -1;
          nextLabels.push({
            id: p.id,
            name: p.name,
            x: (tempVec.x * 0.5 + 0.5) * cw,
            y: (-tempVec.y * 0.5 + 0.5) * ch,
            visible,
            color: p.colorHex,
          });
        }
        setLabels(nextLabels);
      }
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      mqReduced.removeEventListener('change', onMotionChange);
      controls.removeEventListener('start', cancelGlide);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      for (const d of disposables) {
        d.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [planets]);

  return (
    <div className={`relative w-full ${embedded ? 'flex-1' : 'min-h-[calc(100vh-64px)]'} bg-[#04060B] flex flex-col`}>
      {/* Header row (outside WebGL overlay) */}
      <div className={`max-w-[1400px] w-full mx-auto px-5 md:px-10 ${embedded ? 'pb-4' : 'pt-7 pb-4'} flex flex-wrap items-end justify-between gap-4`}>
        <div>
          {!embedded ? (
            <>
              <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-[#D4AF6A]">
                Live Planetary Positions · {formattedDate}
              </p>
              <h1 className="font-serif text-4xl md:text-5xl text-white mt-1.5 leading-tight">
                3D Solar System
              </h1>
            </>
          ) : null}
          <p className="text-sm text-[#A9B2C7] mt-1">
            {embedded ? `Live positions · ${formattedDate} · ` : ''}Drag to rotate, pinch or scroll to zoom, and tap any planet for facts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium uppercase tracking-[0.14em] text-[#E6C987] border-b border-[#D4AF6A]/45 pb-0.5">
            Sizes and distances not to scale
          </span>
          <button
            type="button"
            onClick={handleResetView}
            className="inline-flex items-center gap-2 min-h-[38px] px-3.5 rounded-full border border-white/[0.18] hover:border-[#D4AF6A] text-xs font-medium text-white transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#D4AF6A]" />
            <span>Reset view</span>
          </button>
        </div>
      </div>

      {/* Main 3D Stage */}
      <div className="relative flex-1 w-full min-h-[520px] md:min-h-[600px] border-t border-white/[0.06] overflow-hidden">
        {webglError ? (
          <div className="max-w-xl mx-auto px-6 py-24 text-center space-y-4">
            <h2 className="font-serif text-3xl text-white">3D view unavailable</h2>
            <p className="text-base text-[#B2B9CC] leading-relaxed">{webglError}</p>
            <div className="pt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
              {planets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className="p-3 rounded-xl bg-[#0A0F1A] border border-white/[0.12] hover:border-[#D4AF6A] text-left"
                >
                  <span className="block text-sm font-medium text-white">{p.name}</span>
                  <span className="block text-xs text-[#9AA4BA] mt-0.5">
                    {p.sunDistanceAu.toFixed(2)} AU
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Empty container exclusively owned by Three.js WebGLRenderer */}
            <div
              ref={mountRef}
              className="absolute inset-0 w-full h-full touch-none cursor-grab active:cursor-grabbing"
              role="img"
              aria-label="Interactive 3D Solar System showing planets at their real current positions around the Sun. Sizes and distances not to scale."
            />

            {/* Crisp projected HTML planet labels (no blur over WebGL) */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              {labels.map((lbl) => {
                if (!lbl.visible) return null;
                const isSelected = selectedId === lbl.id;
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    onClick={() => handleSelectPlanet(lbl.id)}
                    style={{
                      transform: `translate(${Math.round(lbl.x)}px, ${Math.round(lbl.y)}px) translate(-50%, -100%)`,
                    }}
                    className={`pointer-events-auto absolute top-0 left-0 px-2 py-0.5 rounded text-[12px] font-medium tracking-[0.02em] transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'text-[#F8E0A3] bg-[#0B101D]/95 border border-[#D4AF6A]'
                        : 'text-[#E8ECF5] bg-[#060911]/78 hover:text-[#F8E0A3]'
                    }`}
                  >
                    {lbl.name}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Selected Planet Fact Card (solid dark rgba, NO backdrop-blur over WebGL) */}
        {selectedPlanet ? (
          <aside className="animate-skycast-rise-in absolute top-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-[340px] z-20 rounded-2xl bg-[#090D16]/95 border border-white/[0.16] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className="w-4 h-4 rounded-full shrink-0"
                  style={{ backgroundColor: selectedPlanet.colorHex }}
                  aria-hidden="true"
                />
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#D4AF6A]">
                    Planet
                  </p>
                  <h2 className="font-serif text-3xl text-white leading-none mt-0.5">
                    {selectedPlanet.name}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={handleResetView}
                aria-label="Close planet details and reset view"
                className="w-9 h-9 rounded-full border border-white/[0.18] flex items-center justify-center text-[#D6DCEA] hover:text-white hover:border-white/[0.4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#DDE2EF] leading-relaxed">{selectedPlanet.summary}</p>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 pt-2 border-t border-white/[0.08] text-xs">
              <div>
                <dt className="text-[#8E98AF]">From the Sun</dt>
                <dd className="text-sm font-medium text-white tabular-nums mt-0.5">
                  {selectedPlanet.sunDistanceAu.toFixed(2)} AU
                </dd>
              </div>
              <div>
                <dt className="text-[#8E98AF]">
                  {selectedPlanet.id === 'earth' ? 'Our home' : 'From Earth today'}
                </dt>
                <dd className="text-sm font-medium text-white tabular-nums mt-0.5">
                  {selectedPlanet.id === 'earth'
                    ? '0.00 AU'
                    : `${selectedPlanet.earthDistanceAu.toFixed(2)} AU`}
                </dd>
              </div>
              <div>
                <dt className="text-[#8E98AF]">Year length</dt>
                <dd className="text-sm font-medium text-white mt-0.5">
                  {selectedPlanet.orbitalPeriodLabel}
                </dd>
              </div>
              <div>
                <dt className="text-[#8E98AF]">Orbit angle</dt>
                <dd className="text-sm font-medium text-white tabular-nums mt-0.5">
                  {selectedPlanet.eclipticLonDeg.toFixed(1)}°
                </dd>
              </div>
            </dl>

            <p className="text-xs text-[#AEB7CC] leading-relaxed border-t border-white/[0.08] pt-3">
              {selectedPlanet.accentFact}
            </p>

            <button
              type="button"
              onClick={() =>
                onAskAssistant(
                  `Tell me about ${selectedPlanet.name} in simple language, including where it is right now (${selectedPlanet.sunDistanceAu.toFixed(
                    2
                  )} AU from the Sun${
                    selectedPlanet.id === 'earth'
                      ? ''
                      : ` and ${selectedPlanet.earthDistanceAu.toFixed(2)} AU from Earth`
                  }) and whether I can see it in the night sky.`
                )
              }
              className="w-full min-h-[46px] rounded-full bg-[#D4AF6A] hover:bg-[#E2C282] text-[#05070B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Ask AI about this</span>
            </button>
          </aside>
        ) : null}

        {/* Bottom Planet Dock (solid dark rgba, NO backdrop-blur over WebGL) */}
        <div className="absolute bottom-24 md:bottom-5 left-0 right-0 z-10 px-4 flex justify-center pointer-events-none">
          <div className="pointer-events-auto max-w-full overflow-x-auto flex items-center gap-1.5 px-2.5 py-2 rounded-full bg-[#090D16]/94 border border-white/[0.14] shadow-xl">
            {planets.map((p) => {
              const active = selectedId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPlanet(p.id)}
                  className={`inline-flex items-center gap-1.5 shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#D4AF6A] text-[#05070B]'
                      : 'text-[#DDE2EF] hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: active ? '#05070B' : p.colorHex }}
                    aria-hidden="true"
                  />
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
