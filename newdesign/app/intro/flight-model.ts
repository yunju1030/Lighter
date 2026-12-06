import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { releaseModel } from "../../components/entry/robot-model";
import { lightRobotStudio, studioPixelRatio } from "../../lib/robot-studio";
import { flightWindow, type FlightSource } from "./flight-source";

export type FlightPose = {
  heading: number;
  gaze: number;
  bank: number;
  pitch: number;
  sourceMix: number;
  blink: number;
};

export async function createFlightModel(canvas: HTMLCanvasElement, source?: FlightSource) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setClearColor(0, 0);
  const world = new THREE.Scene();
  const environment = lightRobotStudio(renderer, world);
  const camera = new THREE.PerspectiveCamera(25, 1, .05, 150);
  let owned: THREE.Object3D | undefined;
  try {
    let actor: THREE.Object3D;
    if (source) {
      actor = source.model.clone(true);
      // The landing releases its GLB on unmount. Give the travelling robot its own buffers.
      actor.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry = node.geometry.clone();
        node.material = Array.isArray(node.material) ? node.material.map((m) => m.clone()) : node.material.clone();
      });
      owned = actor;
    } else {
      const { scene } = await new GLTFLoader().loadAsync("/intro/lighter.glb");
      owned = scene;
      const model = scene.getObjectByName("Robot");
      if (!model) throw new Error("Missing robot");
      actor = model;
      scene.removeFromParent();
    }
    actor.removeFromParent();
    world.add(actor);
    actor.position.set(0, 0, 0);
    actor.scale.divideScalar(actor.scale.x);
    const eyePose = actor.getObjectByName("Eyes")!.children.map((eye) => ({
      eye, x: eye.position.x, z: eye.position.z, yScale: eye.scale.y,
    }));
    const orientation = new THREE.Quaternion();
    const angles = new THREE.Euler(0, 0, 0, "YXZ");
    let resolution = 0;
    return {
      render(pose: FlightPose, size: number, start?: FlightSource) {
        const next = Math.max(88, Math.min(640, Math.ceil(size * studioPixelRatio() / 32) * 32));
        if (next > resolution) { renderer.setSize(next, next, false); resolution = next; }
        const mix = start ? pose.sourceMix : 0;
        camera.position.z = THREE.MathUtils.lerp(6.5, start?.depth ?? 6.5, mix);
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(flightWindow / (2 * camera.position.z)));
        camera.updateProjectionMatrix();
        actor.position.x = (start?.offsetX ?? 0) * mix;
        actor.position.y = (start?.offsetY ?? 0) * mix;
        camera.projectionMatrix.elements[8] = 2 * actor.position.x / flightWindow;
        camera.projectionMatrix.elements[9] = 2 * actor.position.y / flightWindow;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        orientation.setFromEuler(angles.set(pose.pitch, pose.heading, pose.bank));
        actor.quaternion.copy(orientation);
        if (start) actor.quaternion.slerp(start.orientation, mix);
        for (const { eye, x, z, yScale } of eyePose) {
          eye.position.x = x + pose.gaze * .065;
          eye.position.z = z - Math.abs(pose.gaze) * .006;
          eye.scale.y = yScale * (1 - .87 * pose.blink);
        }
        renderer.render(world, camera);
      },
      dispose() {
        releaseModel(actor);
        if (owned && owned !== actor) releaseModel(owned);
        environment.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      },
    };
  } catch (error) {
    if (owned) releaseModel(owned);
    environment.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
}
