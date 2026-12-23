import * as THREE from "three";
import {
  TASHKENT,
  addEarthDetails,
  createEarthMaterial,
  onGlobe,
} from "./earth.js";
import { createAtmosphereGlow } from "../scene/setup.js";
import projectsData from "../data/projects.json";
import { bodyData } from "../data/content.js";

// Helper for radial ring geometry mapping
function createRadialRingGeometry(
  innerRadius,
  outerRadius,
  thetaSegments = 160,
  phiSegments = 32,
) {
  const geo = new THREE.RingGeometry(
    innerRadius,
    outerRadius,
    thetaSegments,
    phiSegments,
  );
  const pos = geo.attributes.position;
  const uvs = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.sqrt(x * x + y * y);
    const u = Math.min(
      1.0,
      Math.max(0.0, (r - innerRadius) / (outerRadius - innerRadius)),
    );
    uvs.setXY(i, u, 0.5);
  }
  geo.attributes.uv.needsUpdate = true;
  return geo;
}

function createSaturnRingTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const w = canvas.width;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, "rgba(0, 0, 0, 0)");
  grad.addColorStop(0.05, "rgba(110, 95, 75, 0.08)");
  grad.addColorStop(0.1, "rgba(145, 128, 100, 0.28)");
  grad.addColorStop(0.18, "rgba(165, 142, 110, 0.42)");
  grad.addColorStop(0.24, "rgba(140, 120, 95, 0.35)");
  grad.addColorStop(0.26, "rgba(30, 25, 20, 0.05)");
  grad.addColorStop(0.27, "rgba(170, 145, 112, 0.50)");
  grad.addColorStop(0.3, "rgba(235, 212, 168, 0.92)");
  grad.addColorStop(0.38, "rgba(245, 225, 182, 0.98)");
  grad.addColorStop(0.46, "rgba(228, 205, 160, 0.90)");
  grad.addColorStop(0.54, "rgba(242, 222, 178, 0.95)");
  grad.addColorStop(0.61, "rgba(220, 195, 150, 0.88)");
  grad.addColorStop(0.625, "rgba(5, 5, 5, 0.02)");
  grad.addColorStop(0.675, "rgba(8, 8, 8, 0.03)");
  grad.addColorStop(0.69, "rgba(215, 195, 160, 0.82)");
  grad.addColorStop(0.77, "rgba(205, 185, 150, 0.78)");
  grad.addColorStop(0.83, "rgba(195, 175, 140, 0.74)");
  grad.addColorStop(0.855, "rgba(10, 8, 6, 0.03)");
  grad.addColorStop(0.865, "rgba(190, 170, 138, 0.70)");
  grad.addColorStop(0.93, "rgba(170, 150, 120, 0.55)");
  grad.addColorStop(0.95, "rgba(10, 8, 6, 0.02)");
  grad.addColorStop(0.965, "rgba(140, 125, 100, 0.35)");
  grad.addColorStop(1.0, "rgba(0, 0, 0, 0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, canvas.height);

  for (let x = 0; x < w; x++) {
    const u = x / w;
    if (
      (u > 0.625 && u < 0.675) ||
      (u > 0.852 && u < 0.868) ||
      u < 0.05 ||
      u > 0.97
    )
      continue;
    const microNoise = Math.sin(x * 0.45) * 0.08 + Math.sin(x * 1.4) * 0.04;
    if (microNoise > 0) {
      ctx.fillStyle = `rgba(255, 245, 225, ${microNoise * 1.35})`;
    } else {
      ctx.fillStyle = `rgba(30, 20, 10, ${-microNoise * 1.65})`;
    }
    ctx.fillRect(x, 0, 1, canvas.height);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function createUranusRingTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const w = canvas.width;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, "rgba(0, 0, 0, 0)");
  grad.addColorStop(0.15, "rgba(120, 210, 225, 0.06)");
  grad.addColorStop(0.35, "rgba(150, 230, 245, 0.35)");
  grad.addColorStop(0.4, "rgba(10, 20, 30, 0.02)");
  grad.addColorStop(0.55, "rgba(160, 235, 250, 0.42)");
  grad.addColorStop(0.7, "rgba(10, 20, 30, 0.02)");
  grad.addColorStop(0.85, "rgba(180, 240, 255, 0.65)");
  grad.addColorStop(0.92, "rgba(190, 245, 255, 0.75)");
  grad.addColorStop(0.95, "rgba(10, 20, 30, 0.02)");
  grad.addColorStop(1.0, "rgba(0, 0, 0, 0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/** Lets the cloud bands of a gas world churn. The motion is bounded, so the
    picture never shears apart however long the tab stays open. */
function addCloudFlow(material, flow) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlow = flow;
    shader.fragmentShader = `uniform float uFlow;\n${shader.fragmentShader.replace(
      "#include <map_fragment>",
      `vec2 fuv = vMapUv;
        fuv.x += 0.014 * sin(fuv.y * 38.0) * sin(uFlow * 0.22 + fuv.y * 9.0)
               + 0.005 * sin(fuv.y * 70.0 + fuv.x * 25.0 + uFlow * 0.7);
        diffuseColor *= texture2D(map, fuv);`,
    )}`;
  };
}

/** A fading tail behind a planet; it turns with the planet's own orbit. */
function createTrail(distance, color) {
  const points = [];
  const colors = [];
  const tint = new THREE.Color(color);
  const SEGMENTS = 64;
  for (let i = 0; i <= SEGMENTS; i++) {
    const k = i / SEGMENTS;
    const angle = k * 1.7;
    points.push(
      new THREE.Vector3(
        Math.cos(angle) * distance,
        0,
        Math.sin(angle) * distance,
      ),
    );
    const fade = (1 - k) ** 2;
    colors.push(tint.r * fade, tint.g * fade, tint.b * fade);
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const trail = new THREE.Line(
    geometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  trail.raycast = () => {};
  return trail;
}

export function initPlanets(
  scene,
  textureLoader,
  interactableObjects,
  onEarthReady,
) {
  const planetsConfig = [
    {
      id: "Mercury",
      name: "Merkuriy",
      radius: 0.95,
      distance: 16,
      speed: 0.012,
      texture: "mercury_2048.webp",
      color: 0xb5b2ad,
      tilt: 0.03,
    },
    {
      id: "Venus",
      name: "Venera",
      radius: 1.35,
      distance: 26,
      speed: 0.0085,
      texture: "venus_2048.webp",
      color: 0xe8c892,
      tilt: 177.3,
      hasAtmosphere: true,
      atmosphereColor: 0xfcd34d,
      atmosphereIntensity: 1.1,
    },
    {
      id: "Earth",
      name: "Yer",
      radius: 1.55,
      distance: 38,
      speed: 0.0062,
      isEarth: true,
      color: 0xffffff,
      tilt: 23.4,
      hasMoon: true,
      moonDistance: 3.4,
    },
    {
      id: "Mars",
      name: "Mars",
      radius: 1.15,
      distance: 50,
      speed: 0.0048,
      texture: "mars_2048.webp",
      color: 0xdb582a,
      tilt: 25.2,
    },
    {
      id: "Jupiter",
      name: "Yupiter",
      radius: 3.0,
      distance: 68,
      speed: 0.0028,
      texture: "jupiter_2048.webp",
      color: 0xc88b3a,
      tilt: 3.1,
    },
    {
      id: "Saturn",
      name: "Saturn",
      radius: 2.5,
      distance: 88,
      speed: 0.002,
      texture: "saturn_2048.webp",
      color: 0xe2bf7d,
      tilt: 26.7,
      hasRings: true,
    },
    {
      id: "Uranus",
      name: "Uran",
      radius: 1.8,
      distance: 108,
      speed: 0.0014,
      texture: "uranus_2048.webp",
      color: 0x4b70dd,
      tilt: 97.8,
      hasUranusRings: true,
      hasAtmosphere: true,
      atmosphereColor: 0x67e8f9,
      atmosphereIntensity: 0.8,
    },
    {
      id: "Neptune",
      name: "Neptun",
      radius: 1.75,
      distance: 126,
      speed: 0.001,
      texture: "neptune_2048.webp",
      color: 0x274687,
      tilt: 28.3,
      hasAtmosphere: true,
      atmosphereColor: 0x3b82f6,
      atmosphereIntensity: 0.9,
    },
    {
      id: "Pluto",
      name: "Pluton",
      radius: 0.65,
      distance: 142,
      speed: 0.0007,
      texture: "pluto_2048.webp",
      color: 0x968570,
      tilt: 122.5,
    },
  ];

  const planetMeshes = [];
  const flow = { value: 0 };
  const GAS = ["Venus", "Jupiter", "Saturn", "Uranus", "Neptune"];
  let earth = null;
  let beacon = null;
  const orbitLines = [];
  let moonMesh = null;
  let moonGroup = null;

  planetsConfig.forEach((cfg, index) => {
    // Find metadata from projects.json
    const meta = projectsData.find((p) => p.id === cfg.id) || {};
    const uzMeta = meta.uz || {};

    // 1. Orbital ring line
    const orbitCurve = new THREE.EllipseCurve(
      0,
      0,
      cfg.distance,
      cfg.distance,
      0,
      2 * Math.PI,
      false,
      0,
    );
    const orbitPoints = orbitCurve.getPoints(384);
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(
      orbitPoints.map((p) => new THREE.Vector3(p.x, 0, p.y)),
    );
    const orbitMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    const orbitLine = new THREE.LineLoop(orbitGeo, orbitMat);
    scene.add(orbitLine);
    orbitLines.push(orbitLine);

    // 2. Planet container group for orbital rotation
    const orbitGroup = new THREE.Group();
    // Golden-angle steps keep neighbouring orbits far apart.
    orbitGroup.rotation.y = index * 2.39996;
    scene.add(orbitGroup);

    const trail = createTrail(cfg.distance, cfg.color);
    orbitGroup.add(trail);
    orbitLines.push(trail);

    // 3. Planet sphere geometry & material
    const planetGeo = new THREE.SphereGeometry(
      cfg.radius,
      ...(cfg.isEarth ? [128, 128] : [48, 48]),
    );
    const matOptions = {
      roughness: 0.85,
      metalness: 0.15,
    };

    if (cfg.texture) {
      const tex = textureLoader.load(`assets/${cfg.texture}`);
      tex.colorSpace = THREE.SRGBColorSpace;
      matOptions.map = tex;
      if (["Mercury", "Mars", "Pluto"].includes(cfg.id)) {
        matOptions.bumpMap = tex;
        matOptions.bumpScale = 0.012;
      }
    }

    const planetMat = cfg.isEarth
      ? createEarthMaterial(textureLoader, onEarthReady)
      : new THREE.MeshStandardMaterial(matOptions);

    if (GAS.includes(cfg.id)) {
      planetMat.map.wrapS = THREE.RepeatWrapping;
      addCloudFlow(planetMat, flow);
    }

    const planet = new THREE.Mesh(planetGeo, planetMat);
    planet.position.x = cfg.distance;
    planet.rotation.z = (cfg.tilt * Math.PI) / 180;
    orbitGroup.add(planet);

    if (cfg.isEarth) {
      earth = planet;
      beacon = addEarthDetails(planet, cfg.radius);
    }

    // 4. Special cases: Atmosphere, Clouds, Rings, Moon
    if (cfg.hasAtmosphere) {
      const atmoGlow = createAtmosphereGlow(
        cfg.radius,
        cfg.atmosphereColor,
        cfg.atmosphereIntensity,
        1.055,
      );
      planet.add(atmoGlow);
    }

    if (cfg.hasMoon) {
      moonGroup = new THREE.Group();
      moonGroup.position.set(cfg.distance, 0, 0);
      orbitGroup.add(moonGroup);

      const moonGeo = new THREE.SphereGeometry(0.38, 32, 32);
      const moonTex = textureLoader.load("assets/moon_1024.webp");
      moonTex.colorSpace = THREE.SRGBColorSpace;
      const moonMat = new THREE.MeshStandardMaterial({
        map: moonTex,
        bumpMap: moonTex,
        bumpScale: 0.004,
        roughness: 0.95,
        metalness: 0.05,
      });
      moonMesh = new THREE.Mesh(moonGeo, moonMat);
      moonMesh.position.x = cfg.moonDistance;
      moonGroup.add(moonMesh);

      moonMesh.userData = {
        ...bodyData("moon"),
        radius: 0.38,
      };
      interactableObjects.push(moonMesh);
    }

    if (cfg.hasRings) {
      const saturnRingGeo = createRadialRingGeometry(
        cfg.radius * 1.35,
        cfg.radius * 2.8,
        160,
        32,
      );
      const saturnRingTex = createSaturnRingTexture();
      const saturnRingMat = new THREE.MeshStandardMaterial({
        map: saturnRingTex,
        emissive: 0xf2d4ad,
        emissiveMap: saturnRingTex,
        emissiveIntensity: 0.16,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        roughness: 0.65,
        metalness: 0.1,
        depthWrite: true,
      });
      // Analytic planet shadow on the rings. The point light is the Sun at world origin.
      saturnRingMat.onBeforeCompile = (shader) => {
        shader.uniforms.globeCenter = { value: new THREE.Vector3() };
        shader.uniforms.globeRadius = { value: cfg.radius };
        saturnRingMat.userData.shadow = shader.uniforms;
        shader.vertexShader = `varying vec3 ringWorld;\n${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n ringWorld=(modelMatrix*vec4(position,1.)).xyz;")}`;
        shader.fragmentShader = `uniform vec3 globeCenter; uniform float globeRadius; varying vec3 ringWorld;\n${shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
          vec3 toGlobe=globeCenter-ringWorld;
          vec3 toLight=normalize(-ringWorld);
          float t=dot(toGlobe,toLight);
          float d=length(toGlobe-toLight*max(t,0.))/globeRadius;
          outgoingLight*=mix(.09,1.,smoothstep(.95,1.04,d));
          #include <opaque_fragment>`,
        )}`;
      };
      const saturnRing = new THREE.Mesh(saturnRingGeo, saturnRingMat);
      saturnRing.onBeforeRender = () => {
        const u = saturnRingMat.userData.shadow;
        if (u) {
          planet.getWorldPosition(u.globeCenter.value);
          u.globeRadius.value = cfg.radius * planet.scale.x;
        }
      };
      saturnRing.rotation.x = Math.PI / 2;
      planet.add(saturnRing);
    }

    if (cfg.hasUranusRings) {
      const uranusRingGeo = createRadialRingGeometry(
        cfg.radius * 1.35,
        cfg.radius * 2.2,
        128,
        24,
      );
      const uranusRingTex = createUranusRingTexture();
      const uranusRingMat = new THREE.MeshStandardMaterial({
        map: uranusRingTex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
        roughness: 0.7,
        metalness: 0.1,
        depthWrite: true,
      });
      const uranusRing = new THREE.Mesh(uranusRingGeo, uranusRingMat);
      uranusRing.rotation.x = Math.PI / 2;
      planet.add(uranusRing);
    }

    // Attach interaction metadata
    planet.userData = {
      id: cfg.id,
      name: cfg.name,
      badge: uzMeta.badge || `${cfg.id} • Tizim`,
      title: uzMeta.title || cfg.name,
      subtitle: uzMeta.subtitle || "",
      content: uzMeta.content || "",
      tags: uzMeta.tags || [],
      actionUrl: meta.link || null,
      actionText: meta.link ? meta.linkText.uz : null,
      githubUrl: meta.link || null,
      githubText: meta.link ? meta.linkText.uz : null,
      radius: cfg.radius,
      distance: cfg.distance,
      orbitGroup,
    };

    interactableObjects.push(planet);
    planetMeshes.push({
      near: planetGeo,
      far: new THREE.SphereGeometry(cfg.radius, 24, 16),
      mesh: planet,
      orbitGroup,
      speed: cfg.speed,
    });
  });

  /** `holdEarth` stops the globe turning, so that a place on it stays put. */
  function update(
    time,
    delta,
    orbitMultiplier = 1,
    holdEarth = false,
    enlarge = false,
  ) {
    flow.value += delta;
    earth.material.uniforms.uWind.value = (time * 0.00065) % 1;
    // From far above, planets at their close-up size are only dots.
    if (!isTrueScale) {
      const size = enlarge ? 1.8 : 1;
      const ease = delta === 0 ? 1 : 1 - Math.exp(-delta * 4);
      for (const { mesh } of planetMeshes) {
        mesh.scale.setScalar(mesh.scale.x + (size - mesh.scale.x) * ease);
      }
    }
    planetMeshes.forEach((p) => {
      p.mesh.geometry = enlarge ? p.far : p.near;
      p.orbitGroup.rotation.y += p.speed * delta * 12 * orbitMultiplier;
      if (!(holdEarth && p.mesh === earth)) p.mesh.rotation.y += delta * 0.45;
    });

    if (moonGroup && moonMesh) {
      moonGroup.rotation.y += delta * 0.65 * orbitMultiplier;
      // Tidally locked to Earth: synchronous rotation
      moonMesh.rotation.y = Math.PI;
      moonMesh.getWorldPosition(earth.material.uniforms.uMoon.value);
      earth.material.uniforms.uMoonRadius.value = holdEarth
        ? 0
        : 0.38 * moonMesh.scale.x;
    }
  }

  // True Astronomical Scale Toggle Mode
  let isTrueScale = false;
  if (typeof window !== "undefined") {
    window.__isTrueScale = false;
    window.__toggleTrueScale = function (force) {
      isTrueScale = force !== undefined ? !!force : !isTrueScale;
      window.__isTrueScale = isTrueScale;

      const trueScales = {
        Mercury: 0.38,
        Venus: 0.95,
        Earth: 1.0,
        Mars: 0.53,
        Jupiter: 11.21,
        Saturn: 9.45,
        Uranus: 4.01,
        Neptune: 3.88,
        Pluto: 0.186,
      };

      planetMeshes.forEach((p) => {
        const pid = p.mesh.userData?.id;
        if (!pid) return;
        if (isTrueScale) {
          const factor =
            (0.5 * (trueScales[pid] || 1.0)) / (p.mesh.userData.radius || 1.0);
          p.mesh.scale.set(factor, factor, factor);
        } else {
          p.mesh.scale.set(1.0, 1.0, 1.0);
        }
      });

      if (moonMesh) {
        if (isTrueScale) {
          const moonFactor = 0.135 / 0.38;
          moonMesh.scale.set(moonFactor, moonFactor, moonFactor);
        } else {
          moonMesh.scale.set(1.0, 1.0, 1.0);
        }
      }

      document
        .getElementById("scale-switch")
        ?.setAttribute("aria-pressed", String(isTrueScale));
      return isTrueScale;
    };
  }

  /** The globe rotation that turns Tashkent to face a compass direction. */
  function earthRotationFacing(azimuth) {
    const local = onGlobe(TASHKENT).applyAxisAngle(
      new THREE.Vector3(0, 0, 1),
      earth.rotation.z,
    );
    return Math.atan2(local.z, local.x) - azimuth - earth.parent.rotation.y;
  }

  return {
    planetMeshes,
    moonMesh,
    earth,
    beacon,
    orbitLines,
    earthRotationFacing,
    update,
  };
}
