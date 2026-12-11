/**
 * The opening view: low over the night side of Earth, Tashkent in frame, the
 * Sun at the limb. While it is on it owns the camera and OrbitControls rests,
 * so the wheel and a finger scroll the page instead.
 */
import * as THREE from "three";
import gsap from "gsap";

const RAD = Math.PI / 180;
const Y = new THREE.Vector3(0, 1, 0);
const HERO_FOV = 35;

const isPhone = () => window.innerWidth <= 820;

/**
 * @param {object} o
 * @param {(azimuth: number) => number} o.earthRotationFacing
 * @param {THREE.Object3D[]} o.hidden what does not belong in this view
 * @param {() => void} o.onLeave
 */
export function createHeroView({
  camera,
  controls,
  earth,
  earthRotationFacing,
  hidden,
  onLeave,
  reducedMotion,
}) {
  const homeFov = camera.fov;
  let active = false;
  let tween = null;
  /** How far into this framing the camera is, 0 to 1. */
  let blend = 0;
  let still = reducedMotion;

  const center = new THREE.Vector3();
  const wanted = new THREE.Vector3();
  const look = new THREE.Vector3();
  const right = new THREE.Vector3();

  /** Finds where the camera belongs from where Earth is now. */
  function place() {
    const [turn, rise, distance] = isPhone()
      ? [-5, 17, 4.2]
      : [-17.5, 18, 2.75];
    earth.getWorldPosition(center);
    wanted
      .copy(center)
      .normalize()
      .applyAxisAngle(Y, turn * RAD)
      .multiplyScalar(Math.cos(rise * RAD));
    wanted.y = Math.sin(rise * RAD);
    wanted
      .normalize()
      .multiplyScalar(distance * earth.userData.radius * earth.scale.x)
      .add(center);
  }

  /** Tashkent sits a little towards the Sun's side of the visible disc. */
  function restingTurn() {
    place();
    const azimuth = Math.atan2(wanted.z - center.z, wanted.x - center.x);
    return earthRotationFacing(azimuth + (isPhone() ? 2 : 10) * RAD);
  }

  /** Moves Earth clear of the text without resizing the canvas. */
  function applyFrame() {
    const { innerWidth: w, innerHeight: h } = window;
    const x = isPhone() ? 0.1 * w : Math.min(0.2 * w, 340);
    const y = isPhone() ? 0.45 * h : 0.25 * h;
    camera.fov = homeFov + (HERO_FOV - homeFov) * blend;
    if (blend > 0) {
      camera.setViewOffset(w, h, -x * blend, -y * blend, w, h);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  }

  function settle() {
    for (const object of hidden) object.visible = !active;
  }

  function enter(instant = reducedMotion) {
    if (active) return;
    active = true;
    controls.enabled = false;
    controls.domElement.style.touchAction = "auto";

    const fromPos = camera.position.clone();
    const fromLook = controls.target.clone();
    const fromBlend = blend;
    const fromTurn = earth.rotation.y;
    // The short way round, so the globe does not spin past the visitor.
    const gap = restingTurn() - fromTurn;
    const turn = Math.atan2(Math.sin(gap), Math.cos(gap));

    const step = (t) => {
      place();
      camera.position.lerpVectors(fromPos, wanted, t);
      look.lerpVectors(fromLook, center, t);
      controls.target.copy(look);
      earth.rotation.y = fromTurn + turn * t;
      blend = fromBlend + (1 - fromBlend) * t;
      applyFrame();
      camera.lookAt(look);
    };

    if (instant) {
      step(1);
      settle();
      return;
    }
    const state = { t: 0 };
    tween = gsap.to(state, {
      t: 1,
      duration: 1.8,
      ease: "power3.inOut",
      onUpdate: () => step(state.t),
      onComplete: () => {
        tween = null;
        settle();
      },
    });
  }

  function leave() {
    if (!active) return;
    active = false;
    tween?.kill();
    tween = null;
    controls.enabled = true;
    controls.domElement.style.touchAction = "none";
    settle();
    onLeave();
  }

  // Every other camera flight announces itself: see animateCamera().
  controls.addEventListener("flight", leave);

  /** Runs each frame. True while this view is what moves the camera. */
  function update(time, delta) {
    if (!active) {
      if (blend > 0) {
        blend = reducedMotion ? 0 : blend * Math.exp(-delta * 5);
        if (blend < 0.002) blend = 0;
        applyFrame();
      }
      return false;
    }
    if (tween) return true;

    place();
    camera.position.copy(wanted);
    controls.target.copy(center);
    camera.lookAt(center);
    if (!still) {
      const reach = wanted.distanceTo(center);
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(
        right,
        reach * Math.sin(time * 0.16) * 0.012,
      );
      camera.position.y += reach * Math.cos(time * 0.13) * 0.006;
      camera.lookAt(center);
    }
    applyFrame();
    return true;
  }

  return {
    enter,
    update,
    isActive: () => active,
    /** A resize can cross the phone breakpoint, which frames Earth anew. */
    resize() {
      if (active && !tween) earth.rotation.y = restingTurn();
    },
    setStill(value) {
      still = value || reducedMotion;
    },
  };
}
