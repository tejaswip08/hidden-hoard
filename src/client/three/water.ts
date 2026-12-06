import * as THREE from 'three';

/** Stylised river: flowing light streaks, sun glints and a sky-tinted fresnel. */
export const makeWaterMaterial = (sunDir: THREE.Vector3) =>
  new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: true,
    vertexColors: true,
    uniforms: {
      ...THREE.UniformsLib.fog,
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#105A72') },
      uMid: { value: new THREE.Color('#208C9B') },
      uShallow: { value: new THREE.Color('#68BDB0') },
      uSky: { value: new THREE.Color('#D8FBFF') },
      uSun: { value: sunDir.clone().normalize() },
      uNight: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vShore;
      varying vec2 vFlow;
      void main() {
        #ifdef USE_COLOR
          vShore = color.r;
          vFlow = color.gb * 2.0 - 1.0;
        #else
          vShore = 0.0;
          vFlow = vec2(1.0, 0.0);
        #endif
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform vec3 uDeep, uMid, uShallow, uSky, uSun;
      uniform float uNight;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vShore;
      varying vec2 vFlow;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      void main() {
        vec2 dir = normalize(vFlow + vec2(0.0001));
        vec2 p = vWorld.xz;
        vec2 drift = p - dir * uTime * 0.55;
        vec2 flow = drift * vec2(0.65, 0.85);
        float n = noise(flow * 1.3 + vec2(0.0, sin(uTime * 0.7 + vWorld.x) * 0.3));
        float n2 = noise(flow * 3.1 - vec2(uTime * 0.3, 0.0));
        // depth bands: deep channel -> mid -> bright turquoise shallows at the banks, broken up by flow noise
        float shore = clamp(vShore + (n - 0.5) * 0.25, 0.0, 1.0);
        vec3 col = mix(uDeep, uMid, smoothstep(0.1, 0.55, shore));
        col = mix(col, uShallow, smoothstep(0.55, 0.95, shore));
        col *= 0.92 + 0.16 * n;
        // white ripples like the reference: thin flowing streaks
        float streak = 0.0;
        float ripple = pow(0.5 + 0.5 * sin(dot(p, dir) * 6.0 - uTime * 2.8 + n * 5.0), 26.0);
        streak = ripple * smoothstep(0.56, 0.8, n) * (0.45 + 0.55 * n2);
        col = mix(col, vec3(0.85, 0.98, 1.0), streak * 0.42 * (0.5 + 0.5 * (1.0 - shore)));
        // soft foam lapping at the bank
        float foam = smoothstep(0.9, 0.99, vShore + 0.06 * sin(uTime * 1.6 + vWorld.x * 2.0 + vWorld.z * 1.3) + (n2 - 0.5) * 0.1);
        col = mix(col, vec3(0.93, 1.0, 1.0), foam * 0.24);
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 N = normalize(vec3((n2 - 0.5) * 0.35, 1.0, (n - 0.5) * 0.35));
        float fres = pow(1.0 - max(dot(V, N), 0.0), 3.0);
        // Broken sky and canopy reflections, modulated by the moving surface.
        vec3 reflected = mix(vec3(0.08, 0.22, 0.18), uSky, smoothstep(0.28, 0.72, noise(p * 0.22 + N.xz)));
        col = mix(col, reflected, fres * 0.5 + 0.08 * shore);
        vec3 H = normalize(V + uSun);
        float spec = pow(max(dot(N, H), 0.0), 120.0);
        col += vec3(1.0, 0.95, 0.8) * spec * 0.4;
        // night: deep blue water with moonlit streaks and soft glowing shallows
        vec3 nightCol = col * vec3(0.30, 0.40, 0.62) + vec3(0.35, 0.62, 1.0) * (streak * 0.9 + spec * 0.6) + vec3(0.10, 0.30, 0.42) * smoothstep(0.6, 1.0, shore) * (0.6 + 0.4 * n2);
        col = mix(col, nightCol, uNight);
        gl_FragColor = vec4(col, 0.94);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
