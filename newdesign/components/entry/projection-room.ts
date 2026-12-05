import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { wallTransform } from "./wall-transform";
import blocking from "../../lib/projection-blocking.json";
import { lightRobotStudio, studioPixelRatio } from "../../lib/robot-studio";
import { buildRobotCast, glowTexture, releaseModel } from "./robot-model";
import { makePopcornProps } from "./popcorn-props";

const { clamp, damp, degToRad, smoothstep } = THREE.MathUtils;

// Smoothly lean into an action, then settle without a repeating mechanical bounce.
function beat(time: number, start: number, peak: number, end: number) {
  return smoothstep(time, start, peak) * (1 - smoothstep(time, peak, end));
}

function fromBlender([x, y, z]: number[]) {
  return new THREE.Vector3(x, z, -y);
}

function surface(width: number, height: number, top: number, bottom: number) {
  const geometry = new THREE.PlaneGeometry(width, height);
  const upper = new THREE.Color(top), lower = new THREE.Color(bottom);
  geometry.setAttribute("color", new THREE.Float32BufferAttribute([
    ...upper, ...upper, ...lower, ...lower,
  ], 3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  return new THREE.Mesh(geometry, material);
}

export function mountProjectionRoom(root: HTMLDivElement, canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: true });
  renderer.setClearColor(0xeaf2f7);
  const world = new THREE.Scene();
  const environment = lightRobotStudio(renderer, world);
  const camera = new THREE.PerspectiveCamera(1, 1, .1, 100);
  camera.position.copy(fromBlender(blocking.camera.position));
  camera.lookAt(fromBlender(blocking.camera.look));
  camera.updateMatrixWorld(true);

  const corners = blocking.screen.corners.map(fromBlender);
  const aim = new THREE.Vector3().lerpVectors(corners[0], corners[2], .5);
  const wallWidth = corners[1].x - corners[0].x;
  const wallHeight = corners[0].y - corners[3].y;

  const wall = surface(80, 24, 0xf7fafc, 0xe9f1f6);
  wall.position.set(0, 12, -blocking.wall);
  const floor = surface(80, 26, 0xd7e3ed, 0xf1f6fa);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 13 - blocking.wall);
  world.add(wall, floor);

  const glow = glowTexture();
  const glowGeometry = new THREE.PlaneGeometry(1, 1);
  const wallGlow = new THREE.Mesh(glowGeometry, new THREE.MeshBasicMaterial({
    map: glow, color: 0x8bdfff, transparent: true, depthWrite: false, toneMapped: false,
  }));
  wallGlow.position.set(aim.x, aim.y, aim.z + .018);
  wallGlow.scale.set(wallWidth * 1.13, wallHeight * 1.37, 1);
  const bounce = new THREE.PointLight(0x69ccff, 0, 2.3);
  world.add(wallGlow, bounce);

  // Subdivide the taper so the light is distributed across the cone, including
  // near the eyes where the span is much smaller than at the wall.
  const slices = 58;
  const fanGeometry = new THREE.PlaneGeometry(1, 1, 1, slices);
  const positions = fanGeometry.getAttribute("position") as THREE.BufferAttribute;
  positions.setUsage(THREE.DynamicDrawUsage);
  const uv = fanGeometry.getAttribute("uv") as THREE.BufferAttribute;
  const distances = Array.from({length: slices + 1}, (_, row) => (1 - row / slices) ** 1.65);
  distances.forEach((t, row) => {
    uv.setY(row * 2, t);
    uv.setY(row * 2 + 1, t);
  });
  const fanEdge = new THREE.Vector3(blocking.screen.spread, -blocking.screen.spreadHeight, 0);
  const fanMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { power: { value: 0 } },
    vertexShader: `
      varying vec2 fanUv;
      void main() {
        fanUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 fanUv;
      uniform float power;
      void main() {
        float edge = abs(fanUv.x * 2.0 - 1.0);
        float feather = exp(-2.4 * edge * edge) * (1.0 - smoothstep(.68, 1.0, edge));
        float depth = 1.0 - .67 * smoothstep(.22, 1.0, fanUv.y);
        vec3 tint = mix(vec3(.13, .78, 1.), vec3(.37, .82, .97), fanUv.y);
        gl_FragColor = vec4(tint, power * feather * depth * .76);
      }`,
  });
  const fan = new THREE.Mesh(fanGeometry, fanMaterial);
  fan.frustumCulled = false;
  world.add(fan);

  const team = root.dataset.entryMode === "projection-team";
  const loader = new GLTFLoader();
  let furnishings: THREE.Group | undefined;
  const floorContact: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  for (const seat of [blocking.cast.green, blocking.cast.red]) {
    const contact = new THREE.Mesh(glowGeometry, new THREE.MeshBasicMaterial({
      map: glow, color: 0x50687a, opacity: .39, depthWrite: false, transparent: true, toneMapped: false,
    }));
    const center = fromBlender(seat.position);
    contact.position.set(center.x, .006, center.z);
    contact.rotation.x = -Math.PI / 2;
    contact.scale.set(1.6, 1.15, 1);
    world.add(contact);
    floorContact.push(contact);
  }
  const popcorn = team ? makePopcornProps(world) : null;
  const shadows = [0, 1, 2].map(() => {
    const shadow = new THREE.Mesh(glowGeometry, new THREE.MeshBasicMaterial({
      map: glow, color: 0x61768d, opacity: 0, transparent: true, depthWrite: false, toneMapped: false,
    }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = .007;
    world.add(shadow);
    return shadow;
  });

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let disposed = false;
  let frame = 0;
  let cleanModels: (() => void) | undefined;

  let layoutVersion = 0;
  function resize() {
    const { width, height } = root.getBoundingClientRect();
    if (!width || !height) return;
    layoutVersion++;
    renderer.setPixelRatio(studioPixelRatio());
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(degToRad(blocking.camera.fov) / 2) / camera.aspect));
    camera.updateProjectionMatrix();
    const viewportQuad = corners.map((corner) => {
      const clip = corner.clone().project(camera);
      return new THREE.Vector2((1 + clip.x) * width / 2, (1 - clip.y) * height / 2);
    });
    root.style.setProperty("--wall-transform", wallTransform(viewportQuad, blocking.screen.width, blocking.screen.height));
  }
  const viewport = new ResizeObserver(resize);
  viewport.observe(root);

  const setLoaded = loader.loadAsync("/projection/screening-room.glb").then(({ scene }) => {
    if (disposed) { releaseModel(scene); return; }
    furnishings = scene;
    world.add(scene);
  }).catch((error) => { if (!disposed) console.warn("The screening-room furniture could not load.", error); });

  void Promise.all([loader.loadAsync("/intro/lighter.glb"), setLoaded]).then(([{scene}]) => {
    const source = scene.getObjectByName("Robot");
    if (!source || disposed) { releaseModel(scene); return; }
    const cast = buildRobotCast(source, world, glow);
    cleanModels = () => { cast.dispose(); releaseModel(scene); };
    const origins = cast.robots.map(({variant}) => fromBlender(blocking.cast[variant.name].position));
    const ray = new THREE.Vector3();
    const eye = new THREE.Vector3();
    const projectors = [...cast.robots[0].emitters].sort((a, b) => a.position.x - b.position.x);
    const sample = new THREE.Vector3();
    const cupTarget = new THREE.Vector3();
    const bodyTargets = cast.robots.map(() => aim.clone());
    const eyeTargets = cast.robots.map(() => aim.clone());
    const gazePoint = aim.clone();
    const cueTarget = aim.clone();
    const beamTarget = aim.clone();
    const far = new THREE.Vector3();
    const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -aim.z);
    const pointerRay = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let lastLayout = -1;
    let lastPreview: HTMLElement | null = null;
    let lastScroll = -1;
    let last = 0;
    let power = 0;
    const mountedAt = performance.now();
    let cueAt: number | undefined;
    let lightAt: number | undefined;

    function render(now: number) {
      if (disposed) return;
      const dt = Math.min((now - last) / 1000, .12);
      const age = (now - mountedAt) / 1000;
      last = now;
      const active = root.hasAttribute("data-entry-projecting");
      const preparing = root.hasAttribute("data-entry-preparing");
      if (root.hasAttribute("data-entry-aiming")) cueAt ??= now;
      if (active || (root.hasAttribute("data-room-premiere") && root.hasAttribute("data-entry-projection-done"))) lightAt ??= now;
      const cue = cueAt === undefined ? 0 : (now - cueAt) / 1000;
      const done = root.hasAttribute("data-entry-projection-done");
      const projectionPower = active ? 1 : preparing ? 0 : .43;
      power = reduced.matches ? projectionPower : damp(power, projectionPower, 8, dt);
      const attended = root.querySelector<HTMLElement>('[data-room-preview][data-revealed="true"]:is(:hover,:focus-within)');
      // A preview cue leads its reveal. The settled cast revisits the actual cards
      // between longer rests, even when the pointer stays outside the wall.
      const frames = root.querySelectorAll<HTMLElement>("[data-room-preview]");
      const stillTime = Math.max(0, (now - (lightAt ?? mountedAt)) / 1000 - 2.5);
      const pageIndex = done && !reduced.matches && frames.length
        ? (Math.max(0, frames.length - 1) + Math.floor(stillTime / 3.35)) % frames.length
        : Number(root.dataset.roomAttention ?? 0);
      const preview = attended ?? frames[pageIndex] ?? null;
      const scroll = preview?.parentElement?.scrollLeft ?? 0;
      if (preview !== lastPreview || lastLayout !== layoutVersion || scroll !== lastScroll) {
        lastPreview = preview;
        lastLayout = layoutVersion;
        lastScroll = scroll;
        cueTarget.copy(aim);
        if (preview) {
          const card = preview.getBoundingClientRect(), room = root.getBoundingClientRect();
          ndc.set(2 * (card.left + card.width / 2 - room.left) / room.width - 1,
            1 - 2 * (card.top + card.height / 2 - room.top) / room.height);
          pointerRay.setFromCamera(ndc, camera);
          pointerRay.ray.intersectPlane(hitPlane, cueTarget);
          cueTarget.x = THREE.MathUtils.clamp(cueTarget.x, corners[0].x, corners[1].x);
          cueTarget.y = THREE.MathUtils.clamp(cueTarget.y, corners[2].y, corners[0].y);
        }
      }
      cast.robots.forEach(({ actor, variant, eyes, pieces, opticalCenter, emitters }, index) => {
        const origin = origins[index];
        const mark = blocking.cast[variant.name];
        const isBlue = index === 0;
        actor.visible = isBlue || team;
        if (!actor.visible) return;

        // On a slow device the first live frame can arrive after the wall is lit.
        // Start from the already visible pose in that case.
        const delay = isBlue ? .09 : index === 1 ? .16 : .39;
        const entrance = cueAt === undefined ? (preparing ? 0 : 1)
          : smoothstep(cue, delay, delay + (isBlue ? .50 : .54));
        const lifted = reduced.matches ? 1 : entrance;
        const dip = cueAt === undefined || reduced.matches ? 0 : beat(cue, 0, .17, .47);
        const landing = cueAt === undefined || reduced.matches ? 0 : beat(cue, delay + .34, delay + .56, delay + .86);
        const snack = lightAt === undefined ? -1 : (now - lightAt) / 1000 - (index === 1 ? .68 : 1.67);
        const catchNod = isBlue || reduced.matches ? 0 : beat(snack, .36, .54, .84);
        const catchLean = isBlue || reduced.matches ? 0 : beat(snack, .05, .34, .70);
        const breathing = reduced.matches ? 0 : Math.sin(age * (isBlue ? 1.74 : 1.53) + variant.phase);
        const inspect = reduced.matches || !done ? 0 : beat((age + variant.phase) % 5.9, 2.7, 3.42, 4.37);
        const height = (isBlue ? .028 : .022) * mark.width * breathing + inspect * (isBlue ? .16 : .065)
          - (1 - lifted) * (isBlue ? .13 : .07) - dip * .09 + landing * .07 + catchLean * .035;
        actor.position.copy(origin);
        actor.position.y += height;
        actor.position.x += isBlue ? (1 - lifted) * -.11 + inspect * .12 : catchLean * -.085;
        actor.position.z += isBlue ? (1 - lifted) * .14 - inspect * .09 : -landing * .10 + catchLean * .07;
        actor.scale.setScalar(mark.width / 1.92);

        // Aim each eye first, then swing the heavier shell into line. Smoothing
        // in wall coordinates keeps the projected fan and its own emitters together.
        const eyeTarget = eyeTargets[index], bodyTarget = bodyTargets[index];
        gazePoint.lerpVectors(aim, cueTarget, isBlue ? .76 : 1);
        if (isBlue) {
          gazePoint.x = clamp(gazePoint.x, corners[0].x + .65, corners[1].x - .65);
          gazePoint.y = clamp(gazePoint.y, corners[2].y + .54, corners[0].y - .54);
        }
        const respond = reduced.matches ? 1 : 1 - Math.exp(-22 * dt);
        eyeTarget.lerp(gazePoint, respond);
        bodyTarget.lerp(eyeTarget, reduced.matches ? 1 : 1 - Math.exp(-(isBlue ? 7.3 : index === 1 ? 5.9 : 4.7) * dt));
        const eyeLeadX = clamp((eyeTarget.x - bodyTarget.x) * -.105, -.115, .115);
        const eyeLeadY = clamp((eyeTarget.y - bodyTarget.y) * .10 + .043 * (1 - lifted), -.06, .07);
        eyes.position.set(eyeLeadX, eyeLeadY, 0);

        ray.copy(bodyTarget).sub(actor.position);
        const horizontal = Math.hypot(ray.x, ray.z);
        // Solve for the translated optical center of the pair, not the body pivot.
        const yaw = Math.atan2(ray.x, ray.z) - Math.asin((opticalCenter.x + eyes.position.x) * actor.scale.x / horizontal);
        const forward = ray.x * Math.sin(yaw) + ray.z * Math.cos(yaw);
        const pitch = Math.asin((opticalCenter.y + eyes.position.y) * actor.scale.y / Math.hypot(forward, ray.y))
          - Math.atan2(ray.y, forward);
        const restYaw = isBlue ? -.31 : index === 1 ? -.31 : .27;
        const bank = isBlue ? 0 : (1 - lifted) * variant.side * .075 + catchLean * .11 + inspect * -.065;
        actor.rotation.set(pitch + (1 - lifted) * .48 + dip * .09 + catchNod * .23,
          yaw + restYaw * (1 - lifted), bank, "YXZ");
        const blink = (age + variant.phase) % variant.period;
        const squint = reduced.matches ? 0 : beat(blink, .1, .17, .28);
        for (const { piece, x, depth, height: open } of pieces) {
          piece.position.z = depth - .18 * ((x + eyes.position.x) ** 2 - x ** 2);
          piece.scale.y = open * (1 - squint * .94);
        }
        if (isBlue) beamTarget.copy(bodyTarget);

        const shadow = shadows[index];
        shadow.position.x = actor.position.x + .08;
        shadow.position.z = actor.position.z - .14;
        shadow.scale.set(mark.width * 1.53, mark.width * .98, 1);
        shadow.material.opacity = .37 - height * .28;

        const props = popcorn && index > 0 ? popcorn.viewers[index - 1] : undefined;
        if (props) {
          const { cup, airborne } = props;
          cup.visible = true;
          cup.scale.setScalar(.016);
          const tip = reduced.matches ? 0 : beat(snack, -.16, .12, .42);
          cup.position.set(actor.position.x - .51, actor.position.y - .26 + .09 * tip, actor.position.z + .26);
          cup.rotation.set(.07 + .20 * tip, -.2, -.11 - .15 * tip);
          const flight = smoothstep(snack, 0, .49);
          airborne.visible = !reduced.matches && snack > 0 && flight < 1;
          if (airborne.visible) {
            airborne.scale.setScalar(.024);
            emitters[0].getWorldPosition(eye);
            emitters[1].getWorldPosition(sample);
            if (sample.distanceToSquared(camera.position) < eye.distanceToSquared(camera.position)) eye.copy(sample);
            cupTarget.copy(cup.position);
            cupTarget.y += .16;
            airborne.position.lerpVectors(cupTarget, eye, flight);
            const arc = Math.sin(flight * Math.PI);
            airborne.position.x -= .22 * arc;
            airborne.position.y += .32 * arc;
            airborne.rotation.z = flight * Math.PI;
          }
        }
      });

      fan.visible = power > .01;
      fanMaterial.uniforms.power.value = power;
      wallGlow.material.opacity = .40 * power;
      bounce.intensity = 1.35 * power;
      if (fan.visible) {
        // Keep both edges of the broad patch on the plaster as its center changes.
        const roomForFan = Math.min(beamTarget.x - corners[0].x, corners[1].x - beamTarget.x);
        const spread = Math.min(1, (roomForFan - .04) / fanEdge.x);
        for (const [side, emitter] of projectors.entries()) {
          emitter.getWorldPosition(eye);
          far.copy(beamTarget).addScaledVector(fanEdge, side === 0 ? -spread : spread);
          far.z += .020;
          for (let ring = 0; ring <= slices; ring++) {
            // PlaneGeometry starts with UV.y=1, the far side of the fan.
            sample.lerpVectors(eye, far, distances[ring]);
            positions.setXYZ(ring * 2 + side, sample.x, sample.y, sample.z);
          }
        }
        positions.needsUpdate = true;
        bounce.position.set(eye.x + .24, eye.y + .20, eye.z + .13);
      }
      renderer.render(world, camera);
      if (!root.hasAttribute("data-room-rendered")) root.dataset.roomRendered = "";
      frame = requestAnimationFrame(render);
    }

    root.dataset.entryRobotsReady = "";
    resize();
    frame = requestAnimationFrame(render);
  }).catch((error) => { if (!disposed) console.warn("Lighter projection room could not load.", error); });

  return () => {
    disposed = true;
    delete root.dataset.roomRendered;
    delete root.dataset.entryRobotsReady;
    root.style.removeProperty("--wall-transform");
    viewport.disconnect();
    cancelAnimationFrame(frame);
    cleanModels?.();
    popcorn?.dispose();
    if (furnishings) releaseModel(furnishings);
    floorContact.forEach(({ material }) => material.dispose());
    environment.dispose();
    glow.dispose();
    glowGeometry.dispose();
    fanGeometry.dispose();
    fanMaterial.dispose();
    wall.geometry.dispose();
    floor.geometry.dispose();
    wall.material.dispose();
    floor.material.dispose();
    wallGlow.material.dispose();
    shadows.forEach(({ material }) => material.dispose());
    renderer.dispose();
  };
}
