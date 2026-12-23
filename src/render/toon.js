// The look: flat cel shading, ink outlines, three light steps.
import * as THREE from "three";

export const INK = 0x1d1113;
export const COLORS = {
  clay: 0xe4472f, clayDark: 0xb93322, void: 0x2a0d16, chalk: 0xfff4e4, stone: 0xf2dcc0, stoneDark: 0xd3ac8c,
  bronze: 0xffb52e, bronzeDark: 0xb8651b, wood: 0x6b3426, skin: 0xa85f3f, sack: 0xe0b878, tin: 0xa9b7bd,
  teams: [0x17a398, 0x6a4bd1], teamsDark: [0x0c6c69, 0x432a94],
};

/** Fighter colours, and the lighter versions for bars and text. Yours first. */
export const TEAM_COLOURS = {
  usual: { name: "Teal and purple", teams: [0x17a398, 0x6a4bd1], dark: [0x0c6c69, 0x432a94], bars: ["#17a398", "#a98bff"], text: ["#8ff0e4", "#d5c6ff"] },
  strong: { name: "Blue and yellow", teams: [0x2b6fe0, 0xf2c31b], dark: [0x17428f, 0xa67c08], bars: ["#4c8df5", "#ffd93b"], text: ["#b5d2ff", "#ffeda0"] },
};
export function setTeamColours(id) {
  const set = TEAM_COLOURS[id] ?? TEAM_COLOURS.usual;
  COLORS.teams = set.teams; COLORS.teamsDark = set.dark; COLORS.bars = set.bars; COLORS.text = set.text;
  const css = globalThis.document?.documentElement.style;
  css?.setProperty("--team", set.bars[0]); css?.setProperty("--foe", set.bars[1]); css?.setProperty("--team-text", set.text[0]); css?.setProperty("--foe-text", set.text[1]);
}
setTeamColours("usual");

const steps = new THREE.DataTexture(new Uint8Array([120, 195, 255]), 3, 1, THREE.RedFormat);
steps.minFilter = steps.magFilter = THREE.NearestFilter;
steps.needsUpdate = true;

export const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: steps, ...extra });

export function outlineMaterial(width = 0.035) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { width: { value: width }, color: { value: new THREE.Color(INK) } },
    vertexShader: `uniform float width;
      void main() {
        vec4 p = vec4(position, 1.0); vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        vec4 v = modelViewMatrix * p;
        v.xyz += normalize(normalMatrix * n) * width;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); #include <colorspace_fragment> }`.replace("; #include", ";\n#include").replace("> }", ">\n}"),
  });
}
const outline = outlineMaterial();

/** A mesh with an ink outline that casts a shadow. */
export function part(geometry, material, { at = [0, 0, 0], scale = [1, 1, 1], turn = [0, 0, 0], ink = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...at); mesh.scale.set(...scale); mesh.rotation.set(...turn);
  mesh.castShadow = true;
  if (ink) mesh.add(new THREE.Mesh(geometry, outline));
  return mesh;
}

/** Take something off the scene for good and free its shapes. Mark a geometry `userData.shared` if others still use it. */
export function discard(scene, object) {
  scene.remove(object);
  object.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
}
