/**
 * Everything that needs WebGL. main.js loads this file with a dynamic import
 * once the page is readable, so neither the text nor the panels wait for it,
 * and a device that cannot draw it loses the picture and nothing else.
 */

import * as THREE from "three";

import { initScene } from "./setup.js";
import { initPostprocessing } from "./postprocessing.js";
import {
  initControls,
  isCameraAnimating,
  resetToOverview,
  stopCamera,
} from "../input/controls.js";
import { initRaycaster } from "../input/raycaster.js";
import { initGestureControl } from "../input/gestures.js";
import { initSun } from "../bodies/sun.js";
import { initPlanets } from "../bodies/planets.js";
import { initAsteroidBelt } from "../bodies/asteroids.js";
import { initStarfield } from "../bodies/starfield.js";
import { glowTexture } from "../bodies/earth.js";
import { createHeroView } from "./views.js";
import { subsolarPoint } from "./daylight.js";
import { createGovernor } from "./governor.js";
import { initPlanetLabels } from "../ui/labels.js";

/**
 * Builds the scene and starts drawing it. Throws when WebGL is unavailable.
 *
 * @param {object} ui what the scene may ask of the page
 * @param {{ overview?: boolean }} [start] open straight on the whole system
 */
// Yield between CPU-heavy setup stages to let input and text paint on slower devices.
const yieldFrame = () =>
  globalThis.scheduler?.yield?.() ??
  new Promise((resolve) => setTimeout(resolve, 0));
export async function bootScene(ui, { overview = false } = {}) {
  const { scene, camera, renderer, sky } = initScene();
  await yieldFrame();
  const life = new AbortController();
  const { signal } = life;
  let raf = 0,
    dirtyUntil = 0;
  function wake() {
    dirtyUntil = performance.now() + 2200;
  }
  const loader = new THREE.LoadingManager();
  loader.onLoad = wake;
  for (const event of ["pointerdown", "wheel", "keydown", "click", "scroll"])
    window.addEventListener(event, wake, { signal, passive: true });
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.buttons) wake();
    },
    { signal },
  );

  const { composer, bloomPass, bloomResolution } = initPostprocessing(
    renderer,
    scene,
    camera,
  );
  composer.setPixelRatio(renderer.getPixelRatio());
  const controls = initControls(camera, renderer);
  const interactableObjects = [];
  const textureLoader = new THREE.TextureLoader(loader);

  const {
    sun,
    prominenceMesh,
    update: updateSun,
  } = initSun(scene, textureLoader, interactableObjects, {
    lowPower: window.matchMedia("(pointer: coarse)").matches,
  });
  const {
    planetMeshes,
    moonMesh,
    earth,
    beacon,
    orbitLines,
    earthRotationFacing,
    update: updatePlanets,
  } = initPlanets(scene, textureLoader, interactableObjects, () => {
    document.getElementById("canvas-container").classList.add("is-ready");
  });
  await yieldFrame();
  const { asteroidBeltGroup, update: updateAsteroids } =
    initAsteroidBelt(scene);
  const { update: updateStarfield } = initStarfield(scene);
  // The scene is the Solar System and nothing else.
  //
  // It used to carry eighteen extra "star" bodies, each with its own orbit
  // LineLoop and glow sprite, plus a black hole with an accretion disk and a
  // Voyager probe. That was 27 orbit rings where there are nine orbits, and a
  // black hole sitting inside a planetary system — the opposite of the real
  // sky it is meant to evoke. Removing them takes the scene from 51 meshes,
  // 27 line loops and 18 sprites down to the Sun, nine planets, the Moon,
  // Saturn's and Uranus' own rings, the asteroid belt and the starfield.

  function getObject(id) {
    if (id === "sun") return sun;
    if (id === "moon") return moonMesh;
    return planetMeshes.find((p) => p.mesh.userData?.id === id)?.mesh ?? null;
  }

  const raycasterController = initRaycaster(
    camera,
    controls,
    interactableObjects,
    (object) => ui.arrived(object.userData.id),
  );

  function focus(id, isTour = false) {
    wake();
    const target = getObject(id);
    if (target) raycasterController.focusOnObject(target, isTour);
  }

  function goOverview() {
    wake();
    raycasterController.clearTarget();
    resetToOverview(camera, controls);
  }

  // Seen from beside Earth the Sun is a glow behind the limb. The system
  // view's corona, sized to be visible from far away, would fill the screen.
  const sunrise = [
    [45, true, 0.84],
    [25, false, 0.28], // spills over the limb, as it would in a lens
  ].map(([size, depthTest, opacity]) => {
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture([
          [0, "rgba(255,244,222,1)"],
          [0.02, "rgba(255,226,176,.85)"],
          [0.055, "rgba(255,190,112,.4)"],
          [0.13, "rgba(255,160,80,.15)"],
          [0.36, "rgba(255,130,55,.045)"],
          [1, "rgba(0,0,0,0)"],
        ]),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        depthTest,
        opacity,
      }),
    );
    glow.scale.setScalar(size);
    glow.raycast = () => {};
    glow.visible = false;
    scene.add(glow);
    return glow;
  });

  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const cityLabel = document.createElement("span");
  cityLabel.className = "city-label";
  cityLabel.setAttribute("aria-hidden", "true");
  document.getElementById("canvas-container").append(cityLabel);
  const beaconAt = new THREE.Vector3();

  function placeCityLabel() {
    beacon.getWorldPosition(beaconAt).project(camera);
    const x = ((beaconAt.x + 1) / 2) * window.innerWidth;
    const y = ((1 - beaconAt.y) / 2) * window.innerHeight;
    cityLabel.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  }

  // A phone has no fill rate to spare for bloom, and the Sun's own shader
  // already draws its glow.
  let bloomAllowed = !window.matchMedia("(pointer: coarse)").matches;
  let ratioScale = 1;

  function applyPixelRatio() {
    renderer.recomputePixelRatio();
    renderer.setPixelRatio(renderer.getPixelRatio() * ratioScale);
    composer.setPixelRatio(renderer.getPixelRatio());
  }

  const showSunrise = (on) => {
    for (const glow of sunrise) glow.visible = on;
    // Bloom is there for the Sun itself; over city lights it is a smear.
    bloomPass.enabled = !on && bloomAllowed;
    cityLabel.hidden = !on;
  };
  const hero = createHeroView({
    camera,
    controls,
    earth,
    earthRotationFacing,
    hidden: [
      sun,
      prominenceMesh,
      moonMesh,
      asteroidBeltGroup,
      ...orbitLines,
      ...planetMeshes.map(({ mesh }) => mesh).filter((mesh) => mesh !== earth),
    ],
    reducedMotion,
    onLeave: () => showSunrise(false),
  });

  function goHero(instant) {
    wake();
    raycasterController.clearTarget();
    stopCamera(camera, controls);
    showSunrise(true);
    hero.enter(instant);
  }

  // Motion nobody asked for stops under "reduce motion" and the pause button.
  let still = reducedMotion;
  let orbitSpeed = 1;
  let isTimeFrozen = false;
  let savedOrbitSpeed = 1;

  const gestures = initGestureControl({
    onOrbit: (deltaX, deltaY) => {
      ui.explore();
      const rotSpeed = 0.005;
      controls.object.position.applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        -deltaX * rotSpeed,
      );
      if (Math.abs(deltaY) > 0.001) {
        controls.object.position.y += deltaY * 0.15;
      }
      controls.update();
    },
    onZoom: (delta) => {
      ui.explore();
      const zoomSpeed = 0.5;
      camera.position.addScaledVector(
        camera.getWorldDirection(new THREE.Vector3()),
        delta * zoomSpeed,
      );
      controls.update();
    },
    onSelect: (target) => {
      if (target && target.userData && target.userData.title) {
        ui.select(target.userData.id);
      }
    },
    getReticleTarget: (normX, normY) => {
      return raycasterController.raycastAt(normX, normY);
    },
    onOverview: () => {
      ui.overview();
    },
    onFreezeToggle: () => {
      isTimeFrozen = !isTimeFrozen;
      if (isTimeFrozen) {
        savedOrbitSpeed = orbitSpeed;
        orbitSpeed = 0;
      } else {
        orbitSpeed = savedOrbitSpeed || 1;
      }
    },
    onTourToggle: () => {
      ui.toggleTour();
    },
    onSwipe: (dir) => navigatePlanetSwipe(dir),
    onVerticalSwipe: (dir) => {
      if (dir === "up") {
        const zoomDir = camera.getWorldDirection(new THREE.Vector3());
        camera.position.addScaledVector(zoomDir, 35);
        controls.update();
      } else {
        ui.overview();
      }
    },
    onSpeedBoostToggle: () => {
      if (orbitSpeed > 1.8) {
        orbitSpeed = 1.0;
      } else {
        orbitSpeed = 3.5;
      }
    },
    onCatalogToggle: () => {
      ui.toggleCatalog();
    },
    onContactToggle: () => ui.select("moon"),
    onScaleToggle: () => {
      if (
        typeof window !== "undefined" &&
        typeof window.__toggleTrueScale === "function"
      ) {
        window.__toggleTrueScale();
      }
    },

    // Thumbs down dismisses whatever is on top. Everything a visitor can open by
    // hand now closes by hand too; previously the only way out of a modal was a
    // mouse or the Escape key, which defeated the point of hand control.
    onBack: () => {
      // Nothing is layered over the scene, so "back" means back to the system.
      if (!ui.back()) ui.overview();
    },

    // Scrolls the topmost scrollable panel, so long lists are reachable without
    // touching the mouse.
    onScroll: (deltaY) => {
      const scrollable = ui.scrollContainer();
      if (scrollable) scrollable.scrollTop += deltaY;
    },

    // Two-hand roll orbits the camera horizontally; the gesture layer has
    // already unwrapped the angle, so this is a plain delta.
    onRoll: (deltaAngle) => {
      ui.explore();
      controls.object.position.applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        deltaAngle,
      );
      controls.update();
    },
  });

  function navigatePlanetSwipe(dir) {
    const planetIds = [
      "Mercury",
      "Venus",
      "Earth",
      "Mars",
      "Jupiter",
      "Saturn",
      "Uranus",
      "Neptune",
      "Pluto",
    ];
    const currentId = raycasterController.getCurrentTarget()?.userData?.id;
    let idx = planetIds.indexOf(currentId);
    if (idx === -1) idx = 0;
    if (dir === "right") {
      idx = (idx + 1) % planetIds.length;
    } else {
      idx = (idx - 1 + planetIds.length) % planetIds.length;
    }
    ui.select(planetIds[idx]);
  }

  // Touch swipe fallback on canvas for touchscreen devices without webcam
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  const canvasContainer = document.getElementById("canvas-container");
  if (canvasContainer) {
    canvasContainer.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 1) {
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
          touchStartTime = Date.now();
        }
      },
      { passive: true, signal },
    );
    canvasContainer.addEventListener(
      "touchend",
      (e) => {
        if (e.changedTouches.length === 1) {
          const dx = e.changedTouches[0].clientX - touchStartX;
          const dy = e.changedTouches[0].clientY - touchStartY;
          const dt = Date.now() - touchStartTime;
          if (Math.abs(dx) > 60 && Math.abs(dy) < 40 && dt < 450) {
            navigatePlanetSwipe(dx > 0 ? "right" : "left");
          }
        }
      },
      { passive: true, signal },
    );
  }

  // 10. Window Event Handlers
  function onWindowResize() {
    wake();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();

    renderer.setSize(window.innerWidth, window.innerHeight);

    // The pixel ratio comes from the budget in src/scene/pixelBudget.js, and
    // is re-derived here because both the viewport and the display's own ratio
    // change when a phone rotates or a window moves between monitors.
    //
    // This must run *after* setSize: three.js recomputes the drawing buffer
    // from the stored size, so calling it the other way round lets setSize
    // reinstate the previous ratio. This function used to carry its own copy
    // of the old width-based rule, which silently overrode the budget — a
    // 1600x857 viewport at DPR 2 went back to 3200x1714 (5.5 MP) the first
    // time the window resized.
    applyPixelRatio();

    hero.resize();
    composer.setSize(window.innerWidth, window.innerHeight);
    if (bloomPass) {
      // Same half-resolution rule as at startup; see postprocessing.js for why.
      const res = bloomResolution(window.innerWidth, window.innerHeight);
      bloomPass.setSize(res.x, res.y);
    }
  }
  let resizeRafId = null;
  function handleThrottledResize() {
    if (resizeRafId) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = null;
      onWindowResize();
    });
  }
  window.addEventListener("resize", handleThrottledResize);

  renderer.domElement.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault();
      document.documentElement.classList.add("no-webgl");
    },
    { signal },
  );
  renderer.domElement.addEventListener(
    "webglcontextrestored",
    () => {
      document.documentElement.classList.remove("no-webgl");
      onWindowResize();
    },
    { signal },
  );

  const planetLabels = initPlanetLabels({
    camera,
    items: planetMeshes.map(({ mesh }) => ({
      id: mesh.userData.id,
      mesh,
      radius: mesh.userData.radius,
    })),
    getTitle: ui.titleOf,
    onSelect: ui.select,
  });

  function refreshText() {
    planetLabels.refreshText();
    cityLabel.textContent = ui.cityName();
  }
  refreshText();

  let last = 0,
    elapsedTime = 0,
    manual = 0;
  const touch = window.matchMedia("(pointer: coarse)").matches;
  function applyDetail(level) {
    bloomAllowed = level === 0 && (!touch || manual === 1);
    bloomPass.enabled = bloomAllowed && !hero.isActive();
    ratioScale = [1, 1, 0.8, 0.67, 0.52][level];
    for (const m of [sun.material, prominenceMesh.material]) {
      const count = level >= 3 || (touch && manual !== 1) ? 2 : 4;
      if (m.defines.OCTAVES !== count) {
        m.defines.OCTAVES = count;
        m.needsUpdate = true;
      }
    }
    onWindowResize();
  }
  const governor = () =>
    createGovernor(
      [1, 2, 3, 4].map((i) => () => applyDetail(i)),
      applyDetail,
    );
  let govern = governor();
  let nightTask = null;
  async function loadNightDetail() {
    const { KTX2Loader } = await import("three/addons/loaders/KTX2Loader.js");
    if (signal.aborted) return;
    const decoder = new KTX2Loader()
      .setTranscoderPath("/assets/basis/")
      .detectSupport(renderer);
    try {
      const map = await decoder.loadAsync("/assets/earth_night_3600.ktx2");
      if (signal.aborted) {
        map.dispose();
        return;
      }
      map.colorSpace = THREE.SRGBColorSpace;
      const night = earth.material.uniforms.uNight;
      if (night.value.isDataTexture) {
        map.dispose();
        nightTask = null;
        return;
      }
      night.value.dispose();
      night.value = map;
      wake();
    } finally {
      decoder.dispose();
    }
  }
  function setQuality(index) {
    if (index === 1 && !nightTask)
      nightTask = loadNightDetail().catch(() => {
        nightTask = null;
        console.warn("Keeping the WebP night map");
      });
    manual = index;
    govern = governor();
    applyDetail(Math.max(0, index - 1));
  }
  document.addEventListener(
    "visibilitychange",
    () => {
      last = 0;
      wake();
    },
    { signal },
  );
  controls.addEventListener("change", () => {
    if (still) dirtyUntil = Math.max(dirtyUntil, performance.now() + 100);
  });
  let live = false,
    minute = -1;
  function animate(now = performance.now()) {
    if (signal.aborted) return;
    raf = requestAnimationFrame(animate);
    if (
      document.hidden ||
      window.scrollY > window.innerHeight ||
      (document.documentElement.classList.contains("reading") &&
        document.documentElement.dataset.view === "hero") ||
      renderer.getContext().isContextLost() ||
      (still && now > dirtyUntil && !gestures.isActive())
    ) {
      last = 0;
      return;
    }
    const frame = last ? (now - last) / 1000 : 0;
    last = now;
    if (!manual && !still) govern(frame);
    const delta = Math.min(frame, 0.1);
    if (!still) elapsedTime += delta;

    if (!hero.update(elapsedTime, delta)) controls.update();

    // Update Celestial Bodies
    updateSun(elapsedTime, camera, !still);
    // The camera flies to where a body was when it was picked, so the orbits
    // hold while one is selected; otherwise it drifts out of the frame.
    const holding = hero.isActive() || raycasterController.hasTarget();
    const planetSpeed = holding || still ? 0 : orbitSpeed;
    updatePlanets(
      elapsedTime,
      still ? 0 : delta,
      planetSpeed,
      hero.isActive(),
      !holding,
    );
    updateAsteroids(elapsedTime, still ? 0 : delta, orbitSpeed);
    updateStarfield(elapsedTime, still ? 0 : delta);

    if (live && minute !== Math.floor(Date.now() / 60000)) {
      minute = Math.floor(Date.now() / 60000);
      earth.material.uniforms.uSolar.value.fromArray(subsolarPoint(new Date()));
    }
    earth.material.uniforms.uLive.value = live;
    for (const glow of sunrise) glow.visible = hero.isActive() && !live;
    beacon.visible = hero.isActive();
    for (const line of orbitLines) line.visible = !holding;
    asteroidBeltGroup.visible = !holding;
    composer.render();
    if (hero.isActive()) placeCityLabel();
    else planetLabels.update();
  }

  if (overview) {
    // No flight in: the planets are the first thing the visitor sees.
    camera.position.set(0, 191, 228);
    controls.target.set(0, 0, 0);
    controls.update();
    showSunrise(false);
  } else {
    goHero(true);
  }

  await yieldFrame();
  canvasContainer.append(renderer.domElement);
  animate();

  function disposeSolarEngine() {
    if (signal.aborted) return;
    life.abort();
    cancelAnimationFrame(raf);
    if (resizeRafId) cancelAnimationFrame(resizeRafId);
    stopCamera(camera, controls);
    gestures.dispose();
    raycasterController.dispose();
    controls.dispose();
    sky.dispose();
    cityLabel.remove();
    planetLabels.dispose();
    for (const pass of composer.passes) pass.dispose?.();
    renderer.domElement.remove();
    for (const p of planetMeshes) {
      (p.mesh.geometry === p.far ? p.near : p.far).dispose();
    }
    if (scene) {
      scene.traverse((obj) => {
        if (obj.geometry) {
          obj.geometry.dispose();
        }
        if (obj.material) {
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => {
              if (m.map) m.map.dispose();
              m.dispose();
            });
          } else {
            obj.material.map?.dispose();
            for (const u of Object.values(obj.material.uniforms ?? {}))
              if (u.value?.isTexture) u.value.dispose();
            obj.material.dispose();
          }
        }
      });
    }
    if (composer && typeof composer.dispose === "function") {
      composer.dispose();
    }
    if (renderer) {
      renderer.dispose();
    }
    window.removeEventListener("resize", handleThrottledResize);
  }

  return {
    camera,
    scene,
    renderer,
    composer,
    controls,
    focus,
    getObject,
    isFlying: isCameraAnimating,
    goOverview,
    goHero,
    setDaylight(value) {
      live = value;
      wake();
    },
    setQuality,
    setStill: (value) => {
      wake();
      still = value || reducedMotion;
      hero.setStill(value);
    },
    /** The beacon at Tashkent carries the assistant's presence, if public. */
    setBeacon: (color) => {
      wake();
      beacon.material.color.set(color ?? 0xffbd47);
    },
    refreshText,
    setOrbitSpeed: (speed) => {
      orbitSpeed = speed;
    },
    dispose: disposeSolarEngine,
  };
}
