import * as THREE from "three";
import { bodyData } from "../data/content.js";

const SUN_RADIUS = 7.2;
/** The billboard reaches three solar radii, room for an erupting loop. */
const CORONA_SIZE = SUN_RADIUS * 6;

// Cheap 3D value noise: no textures, no seams, and it runs on any phone GPU.
const noise = `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < OCTAVES; i++) {
    sum += amp * noise(p);
    p = p * 2.03 + 11.7;
    amp *= 0.5;
  }
  return sum / (1.0 - amp * 2.0);
}
`;

const sunVertexShader = `
varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vWorld;
void main() {
  vLocal = normalize(position);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const sunFragmentShader = `
uniform float uTime;
varying vec3 vLocal;
varying vec3 vNormalW;
varying vec3 vWorld;
${noise}
// A flare: a hot knot with filaments combed out around it.
float flare(vec3 p, vec3 centre, float size, float t) {
  float d = distance(p, normalize(centre)) / size;
  float threads = noise(p * 38.0 + vec3(0.0, t * 0.5, 0.0));
  return exp(-d * d * 3.0) * smoothstep(0.3, 0.85, threads + 0.35 * exp(-d * 4.0));
}
void main() {
  float t = uTime;
  float a = t * 0.035;
  float c = cos(a);
  float s = sin(a);
  vec3 p = vec3(c * vLocal.x - s * vLocal.z, vLocal.y, s * vLocal.x + c * vLocal.z);

  vec3 warp = vec3(noise(p * 4.0 + t * 0.06), noise(p * 4.0 + 7.3 - t * 0.05), noise(p * 4.0 + 19.1));
  float clouds = fbm(p * 4.5 + warp * 1.6);
  float grain = fbm(p * 24.0 + warp * 2.0 + vec3(0.0, t * 0.22, 0.0));
  float heat = clouds * 0.75 + grain * 0.6 - 0.18;

  // Linear colours: ember, orange, amber, gold.
  vec3 colour = mix(vec3(0.42, 0.045, 0.002), vec3(0.95, 0.2, 0.004), smoothstep(0.22, 0.44, heat));
  colour = mix(colour, vec3(1.0, 0.43, 0.012), smoothstep(0.42, 0.62, heat));
  colour = mix(colour, vec3(1.05, 0.68, 0.08), smoothstep(0.6, 0.82, heat));

  float hot = flare(p, vec3(-0.25, 0.1, 0.95), 0.2, t)
            + flare(p, vec3(0.3, 0.22, 0.9), 0.17, t)
            + flare(p, vec3(0.75, -0.3, -0.5), 0.2, t)
            + flare(p, vec3(-0.8, -0.2, -0.45), 0.18, t);
  colour += vec3(1.3, 0.95, 0.4) * hot;

  // Warmer photosphere with a bright centre and cooler limb.
  float facing = clamp(dot(vNormalW, normalize(cameraPosition - vWorld)), 0.0, 1.0);
  float edge = 1.0 - facing;
  colour += vec3(1.03,0.65,0.32)*pow(facing,1.3)*(.82+grain*.38);
  colour += vec3(0.55, 0.3, 0.015) * pow(edge, 2.2);
  colour += vec3(0.6, 0.45, 0.07) * pow(edge, 7.0);

  gl_FragColor = vec4(colour, 1.0);
}
`;

const coronaVertexShader = `
varying vec2 vPos;
void main() {
  // Position on the billboard, in solar radii.
  vPos = position.xy / ${SUN_RADIUS.toFixed(2)};
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const coronaFragmentShader = `
uniform float uTime;
varying vec2 vPos;
${noise}
// One prominence: it grows as an arch on the limb, tears free and fades.
vec3 loop(vec2 q, float angle, float width, float height, float speed, float offset) {
  float phase = fract(uTime * speed + offset);
  vec2 out_ = vec2(cos(angle), sin(angle));
  float u = dot(q, vec2(-out_.y, out_.x));
  float v = dot(q, out_) - 0.96;
  float grow = smoothstep(0.0, 0.55, phase);
  float lift = max(phase - 0.55, 0.0) * height * 2.2;
  float w = width * (0.6 + 0.4 * grow + lift * 0.6);
  float h = height * (0.15 + 0.85 * grow);
  vec2 local = vec2(u, v - lift);
  float wobble = noise(vec3(q * 11.0, uTime * 0.4)) - 0.5;
  float d = abs(length(local / vec2(w, h)) - 1.0 + wobble * 0.3) * min(w, h);
  float strands = 0.35 + 1.3 * noise(vec3(q * 26.0 - out_ * uTime * 0.7, uTime * 0.2));
  float body = exp(-d * d * 900.0) * strands + exp(-d * d * 90.0) * 0.3;
  float fade = smoothstep(0.0, 0.12, phase) * (1.0 - smoothstep(0.7, 1.0, phase));
  body *= fade * smoothstep(0.0, 0.05, v);
  return vec3(0.95, 0.16, 0.006) * body + vec3(0.3, 0.2, 0.01) * body * body;
}
void main() {
  float r = length(vPos);
  if (r < 0.985 || r > 3.0) discard;
  vec2 dir = vPos / r;
  float above = r - 1.0;

  // Soft orange halo, then a wide faint one.
  vec3 colour = vec3(0.8, 0.2, 0.008) * exp(-above * 9.0) * 0.8;
  colour += vec3(0.3, 0.045, 0.002) * exp(-above * 2.2) * 0.45;

  // Short flames licking off the whole limb.
  float f = fbm(vec3(dir * 11.0, r * 9.0 - uTime * 0.45));
  colour += vec3(1.0, 0.33, 0.012) * smoothstep(0.4, 0.8, f) * exp(-above * 13.0) * 1.3;

  colour += loop(vPos, 2.45, 0.2, 0.5, 0.045, 0.45);
  colour += loop(vPos, -0.75, 0.17, 0.36, 0.06, 0.1);
  colour += loop(vPos, 0.55, 0.11, 0.2, 0.085, 0.7);
  colour += loop(vPos, 3.75, 0.13, 0.26, 0.07, 0.3);

  colour *= 1.0 - smoothstep(2.3, 3.0, r);
  gl_FragColor = vec4(colour, 1.0);
}
`;

export function initSun(
  scene,
  textureLoader,
  interactableObjects,
  { lowPower = false } = {},
) {
  const uniforms = { uTime: { value: 0 } };
  const defines = { OCTAVES: lowPower ? 2 : 4 };

  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(SUN_RADIUS, 64, 64),
    new THREE.ShaderMaterial({
      uniforms,
      defines: { ...defines },
      vertexShader: sunVertexShader,
      fragmentShader: sunFragmentShader,
    }),
  );
  sun.renderOrder = 1;
  scene.add(sun);

  const prominenceMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(CORONA_SIZE, CORONA_SIZE),
    new THREE.ShaderMaterial({
      uniforms,
      defines: { ...defines },
      vertexShader: coronaVertexShader,
      fragmentShader: coronaFragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  prominenceMesh.renderOrder = 2;
  prominenceMesh.raycast = () => {};
  scene.add(prominenceMesh);

  // Truthful developer profile attached to Sun
  sun.userData = {
    ...bodyData("sun"),
    radius: SUN_RADIUS,
  };

  interactableObjects.push(sun);

  /** `animate` is false while motion is paused; the billboard still turns. */
  function update(time, camera, animate = true) {
    if (animate) uniforms.uTime.value = time;
    if (camera) prominenceMesh.quaternion.copy(camera.quaternion);
  }

  return { sun, prominenceMesh, update };
}
