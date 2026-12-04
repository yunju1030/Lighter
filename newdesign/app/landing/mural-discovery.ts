import { Group, MathUtils, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from "three";

const { clamp, smoothstep } = MathUtils;
const hingeAxis = new Vector3(0, 0, 1);

export function createDiscovery(mural: Group) {
  const bats: { model: Object3D; home: Vector3; rest: Quaternion; wings: { model: Object3D; rest: Quaternion; side: number }[] }[] = [];
  const target = mural.getObjectByName("Cancel_pigment_target")?.getWorldPosition(new Vector3());
  let joy: MeshStandardMaterial | undefined;

  mural.traverse((node) => {
    const id = /^Bat_(\d+)$/.exec(node.name)?.[1];
    if (id) {
      const wings = [-1, 1].flatMap(side => {
        const model = node.getObjectByName(`Wing${side < 0 ? "L" : "R"}_${id}`);
        return model ? [{ model, rest: model.quaternion.clone(), side }] : [];
      });
      bats.push({ model: node, home: node.position.clone(), rest: node.quaternion.clone(), wings });
    }
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const paint = node.name.startsWith("Frieze_");
    if (!paint && /^Bedrock[_ ]/.test(node.name)) return;
    node.castShadow = !paint;
    node.receiveShadow = true;
    if (!paint) {
      node.material.color.setRGB(.003, .0017, .0009);
      node.material.metalness = .9;
      return;
    }
    node.material.transparent = true;
    node.material.depthWrite = false;
    // Dry pigment follows the wall's light while suppressing hot specular glare.
    node.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", `
        #include <lights_fragment_end>
        reflectedLight.directSpecular *= .07;
      `);
    };
    node.material.alphaTest = .015;
    node.material.emissiveMap = node.material.map;
    node.material.emissive.setRGB(.075, .050, .029);
    node.material.emissiveIntensity = .65;
    if (node.name === "Frieze_joy") {
      node.renderOrder = 1;
      node.material.opacity = 0;
      joy = node.material;
    }
  });

  const turn = new Quaternion();
  let startledAt: number | undefined;
  let complete = false;

  function update(now: number, illuminated: Vector3, inView: boolean) {
    if (complete) return "revealed";
    if (startledAt === undefined && inView && target && illuminated.distanceToSquared(target) < 1.32) startledAt = now;
    if (startledAt === undefined) return "roost";

    const seconds = (now - startledAt) / 1000;
    for (let index = 0; index < bats.length; index++) {
      const { home, model, rest, wings } = bats[index];
      const t = clamp(seconds - .25 - index * .061, 0, 1.3);
      const side = index % 2 ? -1 : 1;
      model.visible = t < 1.17;
      if (!model.visible) continue;
      model.position.copy(home);
      model.quaternion.copy(rest);
      if (t > 0) {
        model.position.x -= (2.15 + index * .35) * t;
        model.position.y += -1.02 * Math.min(t, .25) + Math.max(0, t - .25) * (1.5 + index * .2);
        model.position.z += side * (1.12 + index * .48) * t * (t + .34);
        model.rotateX(-1.11 * smoothstep(t, .03, .37));
        model.rotateY(side * (.25 + .64 * t));
      } else {
        model.rotateZ(.051 * Math.sin(seconds * 41 + index));
      }
      const flap = smoothstep(t, 0, .15) * (1.31 + .81 * Math.sin(t * (24 + index * 3) + index));
      for (const wing of wings) {
        wing.model.quaternion.copy(wing.rest).premultiply(turn.setFromAxisAngle(hingeAxis, wing.side * flap));
      }
    }

    if (joy) joy.opacity = smoothstep(seconds, .63, 1.20);
    complete = seconds >= 1.7;
    return complete ? "revealed" : seconds < .25 ? "stirring" : "flight";
  }

  return { target, update };
}
