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
import { createGovernor } from "./governor.js";
import { initPlanetLabels } from "../ui/labels.js";

/**
 * Builds the scene and starts drawing it. Throws when WebGL is unavailable.
 *
 * @param {object} ui what the scene may ask of the page
 * @param {{ overview?: boolean }} [start] open straight on the whole system
 */
export function bootScene(ui, { overview = false } = {}) {
  const { scene, camera, renderer } = initScene();
  const { composer, bloomPass, bloomResolution } = initPostprocessing(
    renderer,
    scene,
    camera,
  );
  const controls = initControls(camera, renderer);
  const interactableObjects = [];
  const textureLoader = new THREE.TextureLoader();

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
    const target = getObject(id);
    if (target) raycasterController.focusOnObject(target, isTour);
  }

  function goOverview() {
    resetToOverview(camera, controls, () => raycasterController.clearTarget());
  }

  // Seen from beside Earth the Sun is a glow behind the limb. The system
  // view's corona, sized to be visible from far away, would fill the screen.
  const sunrise = [
    [62, true, 1],
    [34, false, 0.5], // spills over the limb, as it would in a lens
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

  initGestureControl({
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
      { passive: true },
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
      { passive: true },
    );
  }

  // 10. Window Event Handlers
  function onWindowResize() {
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

  renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    document.documentElement.classList.add("no-webgl");
  });
  renderer.domElement.addEventListener("webglcontextrestored", () => {
    document.documentElement.classList.remove("no-webgl");
    onWindowResize();
  });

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

  let isPageVisible = !document.hidden;
  document.addEventListener("visibilitychange", () => {
    isPageVisible = !document.hidden;
  });

  const clock = new THREE.Clock();

  const govern = createGovernor([
    () => {
      bloomAllowed = false;
      bloomPass.enabled = false;
    },
    () => {
      ratioScale = 0.75;
      onWindowResize();
    },
    () => {
      ratioScale = 0.55;
      for (const material of [sun.material, prominenceMesh.material]) {
        material.defines.OCTAVES = 2;
        material.needsUpdate = true;
      }
      onWindowResize();
    },
  ]);

  function animate() {
    requestAnimationFrame(animate);

    // Nothing to draw for a hidden tab, or once the opening view has been
    // scrolled off the screen.
    if (!isPageVisible || window.scrollY > window.innerHeight) return;

    const frame = clock.getDelta();
    govern(frame);
    const delta = Math.min(frame, 0.1);
    const elapsedTime = clock.getElapsedTime();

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
    updateStarfield(elapsedTime, delta);

    composer.render();
    if (hero.isActive()) placeCityLabel();
    else planetLabels.update();
  }

  if (overview) {
    // No flight in: the planets are the first thing the visitor sees.
    camera.position.set(0, 165, 195);
    controls.target.set(0, 0, 0);
    controls.update();
    showSunrise(false);
  } else {
    goHero(true);
  }

  animate();

  function disposeSolarEngine() {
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
            if (obj.material.map) obj.material.map.dispose();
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
    goOverview,
    goHero,
    setStill: (value) => {
      still = value || reducedMotion;
      hero.setStill(value);
    },
    /** The beacon at Tashkent carries the assistant's presence, if public. */
    setBeacon: (color) => beacon.material.color.set(color ?? 0xffbd47),
    refreshText,
    setOrbitSpeed: (speed) => {
      orbitSpeed = speed;
    },
    dispose: disposeSolarEngine,
  };
}
