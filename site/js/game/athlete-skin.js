// What the athletes' surfaces look like: the material of the body, and the see-through mesh for strings, swing streak and soft shadow.
import { BufferAttribute, BufferGeometry, MeshLambertMaterial, MeshStandardMaterial, ShaderChunk, Sphere, Vector3 } from '../../lib/three/three.module.js';
import { RACKET } from './athlete-body.js';
import { GRADE } from './look.js';

export const TRAIL = 24; // points in the swoosh
const GLOW = 0.3;        // metres: how far the flash of a hit reaches

// ---------------------------------------------------------------- looks: materials

// The 4th colour number says what a face is made of: 1 cloth, 0.75 skin, 0.5 hair, 0.25 smooth things (shoes, helmet, racket).
// Skin lets a little red light through where day turns to shade, hair and smooth things catch the lamps, cloth hardly does.
const surface = `
  isSkin = 1. - min( 1., abs( vColor.a - .75 ) * 8. );
  isHair = 1. - min( 1., abs( vColor.a - .5 ) * 8. );
  isShiny = 1. - min( 1., abs( vColor.a - .25 ) * 8. );
`;
const finishing = `
  {
    vec3 sheenNormal = normalize( normal ), toEye = normalize( vViewPosition );
    #if NUM_DIR_LIGHTS > 0
      // Broadcast light comes from every side: a weak fill from where the camera stands, so no face is ever black
      outgoingLight += diffuseColor.rgb * directionalLights[ 0 ].color * .1 * saturate( dot( sheenNormal, toEye ) );
    #endif
    #if NUM_DIR_LIGHTS > 0 && !defined( STANDARD )
      vec3 lamp = directionalLights[ 0 ].direction, halfway = normalize( lamp + toEye );
      float lit = max( dot( sheenNormal, halfway ), 0. ), sharp = isShiny * .22 + isHair * .035 + isSkin * .03 + .008;
      outgoingLight += directionalLights[ 0 ].color * pow( lit, 8. + 30. * isShiny + 10. * isHair + 10. * isSkin ) * sharp;
    #endif
    // The stands' lamps behind a player draw a thin pale edge, which keeps dark clothes apart from a dark hall
    float edge = 1. - saturate( dot( sheenNormal, toEye ) );
    outgoingLight += uRim * edge * edge * edge * ( .35 + .65 * saturate( sheenNormal.y + .3 ) );
  }
`;

// detail 2 is High: real materials there, and the film curve is applied to the finished picture instead of here.
// uniforms: the athlete's own. The edge of light is white for everyone, whatever the kit.
export function bodyMaterial(map, detail, uniforms) {
  const high = detail >= 2;
  uniforms.uRim.value.setHex(0xdfe8ff).multiplyScalar(high ? 0.14 : 0.2);
  const m = high ? new MeshStandardMaterial({ map, vertexColors: true, roughness: 0.82, metalness: 0 }) : new MeshLambertMaterial({ map, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nif ( vMapUv.x > 1.5 ) vMapUv.x += uFace;')
      .replace('#include <common>', '#include <common>\nuniform float uFace;');
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uRim;\nfloat isSkin, isHair, isShiny;\n${high ? '' : GRADE}`)
      .replace('void main() {', `void main() {${surface}`)
      .replace('#include <opaque_fragment>', finishing + '#include <opaque_fragment>');
    if (high) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor -= isSkin * .3 + isHair * .3 + isShiny * .45;');
    // Light that reaches a little round the corner looks softer than a hard day and night line, and on skin the red reaches furthest
    else f = f.replace('#include <lights_lambert_pars_fragment>', ShaderChunk.lights_lambert_pars_fragment.replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float dotNL = dot( geometryNormal, directLight.direction );')
      .replace('vec3 irradiance = dotNL * directLight.color;', `vec3 reach = mix( vec3( .2 ), vec3( .42, .24, .18 ), isSkin );
	vec3 irradiance = saturate( ( dotNL + reach ) / ( 1. + reach ) ) * directLight.color;`))
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = grade( gl_FragColor.rgb );');
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => (high ? 'athlete, high' : 'athlete');
  return m;
}

export const glowVertex = `
  attribute float kind;
  uniform vec3 uTip, uAxis, uSide;
  uniform vec4 uBlob[3];
  uniform vec4 uTrail[${TRAIL}];
  uniform vec3 uEdge[${TRAIL}];
  varying vec3 vAt;
  varying float vKind;
  void main() {
    vKind = kind;
    vAt = position;
    vec4 view;
    if ( kind < 0.5 ) view = viewMatrix * vec4( uTip + uSide * position.x + uAxis * position.y, 1.0 );
    else if ( kind < 1.5 ) view = viewMatrix * vec4( uTip, 1.0 ) + vec4( position.xy, 0.0, 0.0 );
    else if ( kind < 2.5 ) {
      int i = int( position.x + 0.5 );
      vec4 t = uTrail[i];
      view = viewMatrix * vec4( mix( t.xyz, uEdge[i], position.y ), 1.0 );
      vAt.z = t.w;
    } else {
      vec4 b = uBlob[int( position.z + 0.5 )];
      view = viewMatrix * vec4( b.x + position.x * b.z, 0.014, b.y + position.y * b.z, 1.0 );
      vAt.z = b.w;
    }
    gl_Position = projectionMatrix * view;
  }
`;
export const glowFragment = `
  uniform vec3 uColor;
  uniform float uFlash, uBright;
  varying vec3 vAt;
  varying float vKind;
  void main() {
    vec4 c;
    if ( vKind < 0.5 ) {
      // White strings. They close up into a faint veil when they get thinner than a pixel.
      vec2 g = vAt.xy / 0.0185, w = fwidth( g );
      vec2 l = smoothstep( vec2( 0.42 ) - w, vec2( 0.42 ) + w * 0.5, abs( fract( g ) - 0.5 ) );
      float s = mix( max( l.x, l.y ), 0.26, smoothstep( 0.35, 0.8, max( w.x, w.y ) ) );
      float a = min( 0.02 + 0.6 * s + 0.55 * uFlash, 1.0 );
      c = vec4( vec3( 0.72 + 0.4 * uFlash ) * a, a );
    } else if ( vKind < 1.5 ) {
      // Only at the moment of the hit
      float a = max( 0.0, 1.0 - length( vAt.xy ) / ${GLOW} );
      c = vec4( vec3( 1.0, 0.97, 0.9 ) * a * a * a * 0.55 * uFlash * uBright, 0.0 );
    } else if ( vKind < 2.5 ) {
      // The streak behind a fast racket, like the blur in a slow camera's picture
      float a = vAt.z * vAt.z * smoothstep( 0.0, 0.8, vAt.y ) * ( 1.0 - 0.6 * smoothstep( 0.86, 1.0, vAt.y ) );
      c = vec4( mix( uColor, vec3( 1.0 ), 0.55 ) * a * 0.36 * uBright, a * 0.2 );
    } else {
      float a = max( 0.0, 1.0 - dot( vAt.xy, vAt.xy ) );
      a *= a * vAt.z;
      c = vec4( vec3( 0.004, 0.006, 0.008 ) * a, a );
    }
    gl_FragColor = c;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Strings, a glow that always faces the camera, the swoosh ribbon and three soft shadows, in one mesh. Shared by everyone.
const glowShapes = {};
export function glowShape(racket) {
  if (glowShapes[racket]) return glowShapes[racket];
  const pos = [], kind = [], idx = [];
  const add = (k, points, faces) => { const o = kind.length; for (const q of points) { pos.push(...q); kind.push(k); } for (const f of faces) idx.push(o + f); };
  const quad = [0, 1, 2, 0, 2, 3], square = (r, z = 0) => [[-r, -r, z], [r, -r, z], [r, r, z], [-r, r, z]];
  for (let i = 0; i < 3; i++) add(3, square(1, i), quad);
  if (racket) {
    const n = 16, rim = Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832) * RACKET.a, Math.sin((i / n) * 6.2832) * RACKET.b, 0]);
    add(0, rim, Array.from({ length: n - 2 }, (_, i) => [0, i + 1, i + 2]).flat());
    add(1, square(GLOW), quad);
  }
  const ribbon = [], faces = [];
  for (let i = 0; i < TRAIL; i++) { ribbon.push([i, 0, 0], [i, 1, 0]); if (i) { const o = i * 2; faces.push(o - 2, o - 1, o, o, o - 1, o + 1); } }
  add(2, ribbon, faces);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('kind', new BufferAttribute(new Float32Array(kind), 1));
  g.setIndex(idx);
  g.boundingSphere = new Sphere(new Vector3(0, 1.2, 0), 3);
  return (glowShapes[racket] = g);
}
