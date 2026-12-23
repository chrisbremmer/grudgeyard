// The look: flat cel shading, ink outlines, three light steps.
import * as THREE from "three";

export const INK = 0x1d1113;
export const COLORS = {
  clay: 0xe4472f, clayDark: 0xb93322, void: 0x2a0d16, chalk: 0xfff4e4, stone: 0xf2dcc0, stoneDark: 0xd3ac8c,
  bronze: 0xffb52e, bronzeDark: 0xb8651b, wood: 0x6b3426, skin: 0xa85f3f, sack: 0xe0b878, tin: 0xa9b7bd,
  teams: [0x17a398, 0x6a4bd1], teamsDark: [0x0c6c69, 0x432a94],
};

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
