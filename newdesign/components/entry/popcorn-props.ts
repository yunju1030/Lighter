import * as THREE from "three";

export function makePopcornProps(world: THREE.Scene) {
  const paper = new THREE.MeshStandardMaterial({ color: 0xfff2e3, roughness: .8 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xeb5d67, roughness: .76 });
  const butter = new THREE.MeshStandardMaterial({ color: 0xffd991, roughness: .91 });
  const rim = new THREE.CylinderGeometry(9.3, 8.8, 2, 16);
  const side = new THREE.CylinderGeometry(9, 6.5, 16, 4, 1, true, 0, Math.PI / 4);
  const puff = new THREE.IcosahedronGeometry(2.4);

  function kernel() {
    const piece = new THREE.Group();
    piece.add(new THREE.Mesh(puff, butter));
    const lobe = new THREE.Mesh(puff, butter);
    lobe.position.set(1.5, 1.3, .6);
    lobe.scale.setScalar(.72);
    piece.add(lobe);
    return piece;
  }

  const viewers = [0, 1].map(() => {
    const cup = new THREE.Group();
    for (let index = 0; index < 8; index++) {
      const panel = new THREE.Mesh(side, index % 2 ? stripe : paper);
      panel.rotation.y = index * Math.PI / 4;
      cup.add(panel);
    }
    const lip = new THREE.Mesh(rim, paper);
    lip.position.y = 8;
    cup.add(lip);
    for (let index = 0; index < 5; index++) {
      const piece = kernel();
      piece.position.set(Math.cos(index * 2.4) * 5.4, 10 + index % 3, Math.sin(index * 2.4) * 5.4);
      piece.rotation.y = index * 1.3;
      cup.add(piece);
    }
    const airborne = kernel();
    cup.visible = airborne.visible = false;
    world.add(cup, airborne);
    return { cup, airborne };
  });

  function dispose() {
    for (const viewer of viewers) world.remove(viewer.cup, viewer.airborne);
    for (const resource of [rim, side, puff, paper, stripe, butter]) resource.dispose();
  }
  return { viewers, dispose };
}
