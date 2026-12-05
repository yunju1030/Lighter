import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export function lightRobotStudio(renderer: THREE.WebGLRenderer, world: THREE.Scene) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  const studio = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(studio, .055);
  world.environment = environment.texture;
  world.environmentIntensity = 1.02;
  studio.dispose();
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xf4f8ff, 1.85);
  key.position.set(-3.8, 6, 4);
  const fill = new THREE.DirectionalLight(0xbfdcff, .8);
  fill.position.set(4.3, 3.1, 3.2);
  world.add(key, fill);
  return environment;
}

export function studioPixelRatio() {
  return Math.min(window.devicePixelRatio, 2);
}
