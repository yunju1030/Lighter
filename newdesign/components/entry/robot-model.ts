import * as THREE from "three";

export const variants = [
  { name: "blue", accent: 0x4fc7ff, phase: .4, period: 4.9, delay: 0, side: 0 },
  { name: "green", accent: 0x55e9a2, phase: 2.1, period: 5.6, delay: .10, side: -1 },
  { name: "red", accent: 0xff656f, phase: 3.7, period: 6.1, delay: .37, side: 1 },
] as const;

export function releaseModel(model: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  model.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
}

export function glowTexture() {
  const surface = document.createElement("canvas");
  surface.width = surface.height = 64;
  const paint = surface.getContext("2d")!;
  const glow = paint.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "rgba(255,255,255,.92)");
  glow.addColorStop(.36, "rgba(255,255,255,.57)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  paint.fillStyle = glow;
  paint.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(surface);
}

export function buildRobotCast(source: THREE.Object3D, world: THREE.Scene, glowMap: THREE.Texture) {
  const created = new Set<THREE.Material>();
  const robots = variants.map((variant) => {
    const actor = source.clone(true);
    actor.visible = false;
    const eyes = actor.getObjectByName("Eyes")!;
    const pieces = eyes.children.map((piece) => ({
      piece, x: piece.position.x, depth: piece.position.z, height: piece.scale.y,
    }));
    const emitters = pieces.filter(({ piece }) => piece.name.startsWith("Green_eye")).map(({ piece }) => piece);
    const opticalCenter = new THREE.Vector3();
    const emitterPosition = new THREE.Vector3();
    for (const emitter of emitters) opticalCenter.add(emitter.getWorldPosition(emitterPosition));
    actor.worldToLocal(opticalCenter.divideScalar(emitters.length));
    // Preserve the authored blue robot. Only eyes and the accent rings change on its two teammates.
    if (variant.side !== 0) actor.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial)) return;
      const eye = node.material.name === "Blue phosphor";
      const ring = /^Side_(joint|inset)/.test(node.name);
      if (!eye && !ring) return;
      const material = node.material.clone();
      created.add(material);
      material.color.set(variant.accent).multiplyScalar(eye ? .85 : node.name.startsWith("Side_joint") ? .16 : .48);
      if (eye) material.emissive.set(variant.accent);
      node.material = material;
    });

    const plume = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowMap, color: variant.accent, depthWrite: false, transparent: true, toneMapped: false,
    }));
    plume.visible = false;
    world.add(actor, plume);
    return {
      variant, actor, eyes, pieces, emitters, opticalCenter, plume,
      gaze: new THREE.Vector2(), look: new THREE.Vector2(), turn: new THREE.Vector2(),
    };
  });

  function dispose() {
    created.forEach((material) => material.dispose());
    robots.forEach(({ plume }) => plume.material.dispose());
  }
  return { robots, dispose };
}
