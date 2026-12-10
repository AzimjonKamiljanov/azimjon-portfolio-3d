/**
 * Everything that needs WebGL. main.js loads this file with a dynamic import
 * once the page is readable, so neither the text nor the panels wait for it,
 * and a device that cannot draw it loses the picture and nothing else.
 */

import * as THREE from "three";
import gsap from "gsap";

import { initScene } from "./setup.js";
import { initPostprocessing } from "./postprocessing.js";
import { initControls, resetToOverview } from "../input/controls.js";
import { initRaycaster } from "../input/raycaster.js";
import { initGestureControl } from "../input/gestures.js";
import { initSun } from "../bodies/sun.js";
import { initPlanets } from "../bodies/planets.js";
import { initAsteroidBelt } from "../bodies/asteroids.js";
import { initStarfield } from "../bodies/starfield.js";
import { initPlanetLabels } from "../ui/labels.js";

/**
 * Builds the scene and starts drawing it. Throws when WebGL is unavailable.
 *
 * @param {object} ui what the scene may ask of the page
 */
export function bootScene(ui) {
  const { scene, camera, renderer } = initScene();
  const { composer, bloomPass, bloomResolution } = initPostprocessing(
    renderer,
    scene,
    camera,
  );
  const controls = initControls(camera, renderer);
  const interactableObjects = [];
  const textureLoader = new THREE.TextureLoader();

  const { sun, update: updateSun } = initSun(
    scene,
    textureLoader,
    interactableObjects,
  );
  const {
    planetMeshes,
    moonMesh,
    update: updatePlanets,
  } = initPlanets(scene, textureLoader, interactableObjects);
  const { update: updateAsteroids } = initAsteroidBelt(scene);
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

  let orbitSpeed = 1;
  let isTimeFrozen = false;
  let savedOrbitSpeed = 1;

  initGestureControl({
    onOrbit: (deltaX, deltaY) => {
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
      ui.closeAll();
      goOverview();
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
        ui.closeAll();
        goOverview();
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
      if (!ui.back()) goOverview();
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

  function startInitialDive() {
    const isMobile = window.innerWidth < 768;
    const finalPos = isMobile
      ? { x: 0, y: 225, z: 235 }
      : { x: 0, y: 165, z: 195 };

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      camera.position.set(finalPos.x, finalPos.y, finalPos.z);
      controls.update();
      return;
    }

    gsap.to(camera.position, {
      x: finalPos.x,
      y: finalPos.y,
      z: finalPos.z,
      duration: 2.4,
      ease: "power2.out",
      onUpdate: () => {
        controls.update();
      },
    });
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
    renderer.recomputePixelRatio();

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

  let isPageVisible = !document.hidden;
  document.addEventListener("visibilitychange", () => {
    isPageVisible = !document.hidden;
  });

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);

    if (!isPageVisible) return;

    const delta = Math.min(clock.getDelta(), 0.1);
    const elapsedTime = clock.getElapsedTime();

    controls.update();

    // Update Celestial Bodies
    updateSun(elapsedTime, camera);
    // The camera flies to where a body was when it was picked, so the orbits
    // hold while one is selected; otherwise it drifts out of the frame.
    const planetSpeed = raycasterController.hasTarget() ? 0 : orbitSpeed;
    updatePlanets(elapsedTime, delta, planetSpeed);
    updateAsteroids(elapsedTime, delta, orbitSpeed);
    updateStarfield(elapsedTime, delta);

    composer.render();
    planetLabels.update();
  }

  animate();

  startInitialDive();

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
    refreshText: () => planetLabels.refreshText(),
    setOrbitSpeed: (speed) => {
      orbitSpeed = speed;
    },
    dispose: disposeSolarEngine,
  };
}
