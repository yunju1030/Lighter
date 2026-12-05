import * as THREE from "three";
import { variants } from "./robot-model";

export function createUploadLight(world: THREE.Scene) {
  const slices = 12;
  const lights = variants.map(({ accent }) => {
    // Long, widening fans need intermediate rows so their feathered edges stay straight.
    const geometry = new THREE.PlaneGeometry(1, 1, 1, slices);
    const vertices = geometry.getAttribute("position") as THREE.BufferAttribute;
    vertices.setUsage(THREE.DynamicDrawUsage);
    const material = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { tint: { value: new THREE.Color(accent) }, power: { value: 0 }, team: { value: 0 } },
      vertexShader: `varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `uniform vec3 tint; uniform float power; uniform float team; varying vec2 vUv;
        void main() {
          float edge = min(vUv.x, 1. - vUv.x);
          float rim = 1. - smoothstep(0., max(fwidth(vUv.x) * 1.8, .045), edge);
          float center = 1. - smoothstep(.05, .5, abs(vUv.x - .5));
          float a = .046 + rim * .51 + center * .026;
          float softFan = smoothstep(0., .045, edge) * (.10 + .075 * vUv.y + rim * .26);
          gl_FragColor = vec4(tint, mix(a, softFan, team) * power);
          #include <colorspace_fragment>
        }`,
    });
    const light = new THREE.Mesh(geometry, material);
    light.frustumCulled = false;
    light.visible = false;
    light.renderOrder = 3;
    world.add(light);
    return { light, vertices, material, geometry };
  });
  const eye = new THREE.Vector3();
  return {
    aim(index: number, emitters: THREE.Object3D[], target: THREE.Vector3, width: number, power: number, team = false) {
      const { light, vertices, material } = lights[index];
      light.visible = power > .01;
      if (!light.visible) return;
      emitters.forEach((emitter, eyeIndex) => {
        emitter.getWorldPosition(eye);
        const endX = target.x + (eyeIndex ? width : -width);
        for (let row = 0; row <= slices; row++) {
          const t = row / slices;
          vertices.setXYZ(row * 2 + eyeIndex, eye.x + (endX - eye.x) * t,
            eye.y + (target.y - eye.y) * t, eye.z + (target.z - eye.z) * t);
        }
      });
      vertices.needsUpdate = true;
      material.uniforms.power.value = power;
      material.uniforms.team.value = Number(team);
    },
    dispose() { lights.forEach(({ material, geometry }) => { material.dispose(); geometry.dispose(); }); },
  };
}
