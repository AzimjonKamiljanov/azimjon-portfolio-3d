/**
 * Earth at night: the surface, the air, the city lights, and the beacon at
 * Tashkent.
 */
import * as THREE from "three";

const RAD = Math.PI / 180;
export const TASHKENT = { lat: 41.3, lon: 69.24 };

// NASA's Black Marble; phones get the smaller copy.
const NIGHT_MAP =
  window.innerWidth <= 820
    ? "assets/earth_night_1024.webp"
    : "assets/earth_night_2048.webp";

/** Latitude and longitude on three's sphere, as a point of the given radius. */
export function onGlobe({ lat, lon }, radius = 1) {
  const phi = (lon + 180) * RAD;
  const theta = (90 - lat) * RAD;
  return new THREE.Vector3(
    -Math.cos(phi) * Math.sin(theta),
    Math.cos(theta),
    Math.sin(phi) * Math.sin(theta),
  ).multiplyScalar(radius);
}

const SURFACE_VERTEX = /* glsl */ `
  varying vec2 vUv; varying vec3 vN; varying vec3 vW;varying vec3 localNormal;
  void main() {
    vUv = uv;localNormal=normal;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

// The Sun is at the origin of the scene.
const SURFACE_FRAGMENT = /* glsl */ `
  uniform sampler2D uDay;
  uniform sampler2D uNight;
  uniform sampler2D uOcean;
  uniform sampler2D uCloud;
  uniform vec3 uMoon; uniform float uMoonRadius; uniform float uWind;uniform vec3 uSolar;uniform bool uLive;
  varying vec2 vUv; varying vec3 vN; varying vec3 vW;varying vec3 localNormal;
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vW);
    float d = uLive?dot(normalize(localNormal),uSolar):dot(N, normalize(-vW));
    float day = smoothstep(-0.1, 0.22, d);
    vec3 land = texture2D(uDay, vUv).rgb;

    vec3 col = land * max(d, 0.0) * 2.2;
    // Low sun along the terminator.
    col *= mix(vec3(1.5, 0.72, 0.42), vec3(1.0), smoothstep(0.0, 0.34, d));

    // Angular separation of the Moon from the Sun for this surface point.
    // The scene uses compressed distances, so the penumbra is illustrative.
    vec3 towardsMoon = uMoon-vW;
    float along = dot(towardsMoon,normalize(-vW));
    float crossDistance = length(towardsMoon - normalize(-vW)*along);
    float penumbra = max(.001,along*.065);
    if(!uLive && along>0. && uMoonRadius>0.)
      col *= mix(.08,1.,smoothstep(max(.0,uMoonRadius-penumbra),uMoonRadius+penumbra,crossDistance));
    // City lights: the signal, without the map's blue haze and noise floor.
    vec3 n = texture2D(uNight, vUv).rgb;
    float lum = smoothstep(0.006, 0.32, max(n.r, n.g) - n.b * 0.3);
    vec3 city = mix(vec3(1.0, 0.46, 0.13), vec3(1.0, 0.83, 0.55), lum);
    col += city * (lum * 1.15 + lum * lum * 2.15) * (1.0 - day);

    // Moonlight, so that continents read against the sea.
    col += (land * vec3(0.5, 0.72, 1.2) * 0.19 + vec3(0.0012, 0.0026, 0.0062))
      * (1.0 - day);

    vec3 sunDir=normalize(-vW);
    float water=texture2D(uOcean,vUv).r;
    float glint=pow(max(0.,dot(reflect(-sunDir,N),V)),80.);
    vec2 drift=vec2(uWind,0.);
    float cloud=texture2D(uCloud,fract(vUv+drift)).a;
    float shadow=texture2D(uCloud,fract(vUv+drift+vec2(0.002,0.001))).a;
    col*=1.-shadow*.4*day;
    if(!uLive)col+=vec3(1.,.86,.67)*water*glint*day*1.8;
    col=mix(col,vec3(.88,.94,1.)*(.047+max(0.,d)*1.35),min(.8,cloud*.84));
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    col += vec3(0.16, 0.38, 0.9) * rim
      * (0.1 + 1.1 * smoothstep(-0.3, 0.4, d));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const AIR_VERTEX = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

// Brightness from how close the view ray passes to the surface, which keeps
// the limb clean at any distance.
const AIR_FRAGMENT = /* glsl */ `
  uniform vec3 uCenter; uniform float uR; uniform float uRa; uniform vec3 uSun;
  varying vec3 vW;
  void main() {
    vec3 rd = normalize(vW - cameraPosition);
    vec3 p = cameraPosition + rd * dot(uCenter - cameraPosition, rd);
    float h = (length(p - uCenter) - uR) / (uRa - uR);
    float edge = exp(-max(h, 0.0) * 6.0) * (1.0 - smoothstep(0.55, 1.0, h));
    float lit = smoothstep(-0.42, 0.5,
      dot(normalize(p - uCenter), uSun));
    float cosine=clamp(dot(rd,uSun),-1.,1.);
    float rayleigh=.75*(1.+cosine*cosine);
    // Henyey–Greenstein forward scattering, bounded for the HDR pass.
    float g=.72;
    float mie=min(1.,.06*(1.-g*g)/pow(1.+g*g-2.*g*cosine,1.5));
    vec3 col = mix(vec3(0.1, 0.22, 0.62), vec3(0.26, 0.55, 1.0), lit);
    col = mix(col, vec3(1.0, 0.58, 0.24), clamp(mie * 1.25, 0.0, 1.0));
    float a = edge * (0.07 + lit * .77*rayleigh + mie * 1.1);
    gl_FragColor = vec4(col * a, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** A soft round glow drawn on a canvas. */
export function glowTexture(stops) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** `onReady` runs once the day map is in, or has failed to load. */
export function createEarthMaterial(textureLoader, onReady) {
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  const uniforms = {
    uDay: { value: black },
    uNight: { value: black },
    uOcean: { value: black },
    uCloud: { value: black },
    uMoon: { value: new THREE.Vector3() },
    uMoonRadius: { value: 0 },
    uWind: { value: 0 },
    uSolar: { value: new THREE.Vector3() },
    uLive: { value: false },
  };
  const load = (url, name, then = () => {}) =>
    textureLoader.load(
      url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 8;
        uniforms[name].value = texture;
        then();
      },
      undefined,
      then,
    );
  load("assets/earth_atmos_2048.webp", "uDay", onReady);
  load(NIGHT_MAP, "uNight");
  load("assets/earth_clouds_2048.webp", "uCloud");
  load("assets/earth_specular_2048.webp", "uOcean");
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SURFACE_VERTEX,
    fragmentShader: SURFACE_FRAGMENT,
  });
}

function createAir(globe, radius) {
  const uniforms = {
    uCenter: { value: new THREE.Vector3() },
    uR: { value: radius },
    uSun: { value: new THREE.Vector3() },
    uRa: { value: radius * 1.14 },
  };
  const air = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.14, 96, 96),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: AIR_VERTEX,
      fragmentShader: AIR_FRAGMENT,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  air.onBeforeRender = () => {
    globe.getWorldPosition(uniforms.uCenter.value);
    const light = globe.material.uniforms;
    if (light.uLive.value)
      uniforms.uSun.value
        .copy(light.uSolar.value)
        .transformDirection(globe.matrixWorld);
    else uniforms.uSun.value.copy(uniforms.uCenter.value).normalize().negate();
    uniforms.uR.value = radius * globe.scale.x;
    uniforms.uRa.value = uniforms.uR.value * 1.14;
  };
  return air;
}

function createBeacon(radius) {
  const beacon = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture([
        [0, "rgba(255,255,255,1)"],
        [0.14, "rgba(255,255,255,.85)"],
        [0.3, "rgba(255,255,255,.22)"],
        [1, "rgba(0,0,0,0)"],
      ]),
      color: 0xffbd47,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: false,
    }),
  );
  beacon.position.copy(onGlobe(TASHKENT, radius * 1.004));
  beacon.scale.setScalar(0.026);
  beacon.material.depthTest = false;
  return beacon;
}

/** Dresses the globe and returns the beacon. */
export function addEarthDetails(globe, radius) {
  const beacon = createBeacon(radius);
  const details = [createAir(globe, radius), beacon];
  for (const object of details) {
    object.raycast = () => {}; // Only the globe itself can be picked.
    globe.add(object);
  }
  return beacon;
}
