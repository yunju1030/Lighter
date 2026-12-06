import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { lightRobotStudio, studioPixelRatio } from "../../lib/robot-studio";
import { releaseModel } from "../entry/robot-model";
import { bays, buildCabinet, cabinetX, cabinetZ, categories, contactTexture, dressBinder, printedCase, writingDesk, type ArchiveItem } from "./room-props";

export type ArchiveRoomState = {
  mode: "about" | "checkout" | "returning" | "library" | "detail";
  selectedId: string;
  reducedMotion: boolean;
  category?: string;
  scanTarget?: HTMLElement | null;
  scanKey?: number;
};
type Callbacks = {
  onReady(): void;
  onRead?(): void;
  onBeam?(origin: {x: number; y: number} | null): void;
  onError?(): void;
  onSelect(id: string): void;
  onHover(id: string): void;
};
type Book = {
  model: THREE.Object3D;
  cover: THREE.Object3D;
  paper: THREE.Object3D;
  proxy: THREE.Mesh;
  shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  shelf: THREE.Vector3;
  index: number;
  wave: number;
};
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const desktopZ = 2.2;

export function mountArchiveRoom(canvas: HTMLCanvasElement, items: readonly ArchiveItem[], initial: ArchiveRoomState, callbacks: Callbacks) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power" });
  renderer.setClearColor(0xeaf0f3);
  renderer.setPixelRatio(Math.min(studioPixelRatio(), 1.7));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const world = new THREE.Scene();
  world.background = new THREE.Color(0xe8eff3);
  world.fog = new THREE.Fog(0xe8eff3, 12, 32);
  const environment = lightRobotStudio(renderer, world);
  world.environmentIntensity = .61;
  // Close softboxes create local falloff and moving material highlights as a
  // cover turns. An environment alone would light a flat cover uniformly.
  const deskSoftbox = new THREE.PointLight(0xfff7e8, 19, 7, 2);
  deskSoftbox.position.set(-2.4, 4.5, desktopZ + 1.2);
  const deskRim = new THREE.PointLight(0xd3edff, 14, 5, 2);
  deskRim.position.set(1.15, 2.8, desktopZ - 1.7);
  const cabinetSoftbox = new THREE.PointLight(0xe5f2ff, 18, 8, 2);
  cabinetSoftbox.position.set(cabinetX - 2.7, 4.8, cabinetZ + 2.1);
  world.add(deskSoftbox, deskRim, cabinetSoftbox);
  const key = world.children.find((node) => node instanceof THREE.DirectionalLight) as THREE.DirectionalLight;
  key.color.set(0xfffaf1);
  key.intensity = 1.24;
  key.position.set(-5, 7, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 6, bottom: -6, near: .3, far: 30 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -.0003;
  key.shadow.normalBias = .026;
  key.shadow.intensity = .42;
  key.shadow.radius = 3;
  const camera = new THREE.PerspectiveCamera(31, 1, .06, 70);
  const cabinet = buildCabinet();
  world.add(cabinet);
  const desk = writingDesk();
  const deskSurface = .145;
  desk.position.set(0, deskSurface / 2, desktopZ + .36);
  world.add(desk);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), new THREE.MeshStandardMaterial({
    color: 0xd5e1e7, roughness: .84, metalness: .025,
  }));
  floor.receiveShadow = true;
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.012;
  world.add(floor);
  const contact = contactTexture();
  const shadowGeometry = new THREE.PlaneGeometry(1, 1);
  function shadow() {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, map: contact, toneMapped: false, depthWrite: false });
    const node = new THREE.Mesh(shadowGeometry, mat);
    node.rotation.x = -Math.PI / 2;
    world.add(node);
    return node;
  }
  const robotShadow = shadow();
  const cabinetShadow = shadow();
  cabinetShadow.position.set(cabinetX, -.007, cabinetZ + .1);
  cabinetShadow.scale.set(7.1, 2.85, 1);
  cabinetShadow.material.opacity = .68;

  const ray = new THREE.Raycaster();
  const point = new THREE.Vector2();
  const proxyGeometry = new THREE.BoxGeometry(1.48, 1.90, .255);
  const proxyMaterial = new THREE.MeshBasicMaterial();
  const target = new THREE.Vector3(), local = new THREE.Vector3(), shelfPos = new THREE.Vector3();
  const cameraAim = new THREE.Vector3(), cameraOffset = new THREE.Vector3(), direction = new THREE.Vector3();
  const robotPos = new THREE.Vector3(), scanEnd = new THREE.Vector3();
  const beamPlane = new THREE.Plane(), scratch = new THREE.Vector3();
  const books: Book[] = [];
  const beams = [0, 1].map(() => {
    const mat = new THREE.MeshBasicMaterial({ color: 0x38b6ce, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.008, .003, 1, 8, 1, true), mat);
    world.add(beam);
    return beam;
  });
  const up = new THREE.Vector3(0, 1, 0);
  let disposed = false, loaded = false, frame = 0, width = 1, height = 1, last = 0;
  let lastDrawRequest = performance.now(), inView = true;
  const visibility = new IntersectionObserver(entries => {
    inView = entries.some(entry => entry.isIntersecting);
    if (inView) lastDrawRequest = performance.now();
  });
  visibility.observe(canvas);
  let state = initial;
  let modeStarted = performance.now() / 1000;
  let scanStarted = -Infinity;
  let selected = Math.max(0, items.findIndex((i) => i.routeId === initial.selectedId));
  let browse = selected, focus = selected;
  let shelfMix = ["library", "detail"].includes(state.mode) ? 1 : 0;
  let tuck = 0;
  let pull = state.mode === "checkout" ? 1 : 0;
  let openMix = state.mode === "detail" || state.mode === "checkout" ? 1 : 0;
  let robot: THREE.Object3D | null = null;
  let robotSource: THREE.Object3D | null = null;
  let binderSource: THREE.Object3D | null = null;
  let eyes: { node: THREE.Object3D; height: number }[] = [];
  let pointerX: number | null = null, dragOrigin: number | null = null, lastMotion = 0, moved = false;
  let lastEmitted = "", hovered = -1, beamVisible = false;
  let printRequest = 0;
  let printUrl = "";
  const printMaterial = new THREE.MeshBasicMaterial({color: 0xffffff, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1});
  const print = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), printMaterial);
  const printLoader = new THREE.ImageLoader();
  function updatePrint() {
    const item = items[selected];
    const book = books[selected];
    const url = state.mode === "detail" ? item?.illustration ?? "" : "";
    if (!book || url === printUrl) return;
    printUrl = url;
    const request = ++printRequest;
    print.removeFromParent();
    printMaterial.map?.dispose();
    printMaterial.map = null;
    if (!url) return;
    void printLoader.loadAsync(url).then((image) => {
      if (disposed || request !== printRequest) return;
      const texture = printedCase(item, image);
      print.scale.set(1.19, 1.55, 1);
      print.position.set(.697, -.012, .011);
      printMaterial.map = texture;
      printMaterial.needsUpdate = true;
      book.paper.add(print);
      lastDrawRequest = performance.now();
    }).catch(() => {});
  }

  function resize() {
    lastDrawRequest = performance.now();
    const box = canvas.getBoundingClientRect();
    width = Math.max(1, box.width);
    height = Math.max(1, box.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function emitHover(i: number) {
    if (i < 0 || !items[i]) return;
    const id = items[i].routeId;
    if (lastEmitted === id) return;
    lastEmitted = id;
    callbacks.onHover(id);
  }
  function picked(e: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    point.set((e.clientX - box.left) / width * 2 - 1, 1 - (e.clientY - box.top) / height * 2);
    ray.setFromCamera(point, camera);
    if (state.mode === "detail") {
      const open = books[selected]?.model;
      return open && ray.intersectObject(open, true).length ? selected : -1;
    }
    const hits = ray.intersectObjects(books.filter((b) => b.model.visible).map((b) => b.proxy), false);
    return hits.length ? Number(hits[0].object.userData.index) : -1;
  }
  function pointerDown(e: PointerEvent) {
    if ((state.mode !== "about" && state.mode !== "library" && state.mode !== "detail") || e.button !== 0) return;
    pointerX = dragOrigin = e.clientX;
    moved = false;
    canvas.setPointerCapture(e.pointerId);
  }
  function pointerMove(e: PointerEvent) {
    if (!loaded) return;
    if (state.mode !== "about" && state.mode !== "library" && state.mode !== "detail") return;
    if (e.pointerType === "touch" && dragOrigin === null) return;
    const delta = pointerX === null ? 0 : e.clientX - pointerX;
    pointerX = e.clientX;
    if (dragOrigin !== null && Math.abs(e.clientX - dragOrigin) > 5) moved = true;
    const i = picked(e);
    if (state.mode === "detail") {
      canvas.style.cursor = i < 0 ? "" : "pointer";
      return;
    }
    if (state.mode === "library") {
      if (hovered !== i) lastDrawRequest = performance.now();
      hovered = i;
      if (i >= 0) emitHover(i);
    } else if (i >= 0 || dragOrigin !== null) {
      // A continuous movement advances the physical stack. The stop lands on a detent.
      browse = clamp(browse + delta / Math.max(44, width * .093), 0, items.length - 1);
      lastMotion = performance.now();
      emitHover(Math.round(browse));
    }
    canvas.style.cursor = i < 0 ? "" : state.mode === "about" ? (dragOrigin === null ? "grab" : "grabbing") : "pointer";
  }
  function finishPointer(e: PointerEvent, activate: boolean) {
    if (dragOrigin === null) return;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (activate && !moved) {
      const i = picked(e);
      if (i >= 0) {
        if (state.mode === "detail") callbacks.onRead?.();
        else callbacks.onSelect(items[i].routeId);
      }
    }
    browse = Math.round(browse);
    dragOrigin = null;
    pointerX = null;
    canvas.style.cursor = "";
  }
  const pointerUp = (e: PointerEvent) => finishPointer(e, true);
  const pointerCancel = (e: PointerEvent) => finishPointer(e, false);
  const pointerLeave = () => {
    if (dragOrigin !== null) return;
    pointerX = null;
    if (hovered !== -1) lastDrawRequest = performance.now();
    hovered = -1;
    lastEmitted = "";
    browse = Math.round(browse);
    canvas.style.cursor = "";
  };
  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("pointermove", pointerMove);
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("pointercancel", pointerCancel);
  canvas.addEventListener("pointerleave", pointerLeave);
  function setState(next: ArchiveRoomState) {
    const now = performance.now() / 1000;
    const changedMode = next.mode !== state.mode;
    if (changedMode || next.selectedId !== state.selectedId || next.reducedMotion !== state.reducedMotion ||
      next.category !== state.category || next.scanKey !== state.scanKey) lastDrawRequest = now * 1000;
    if (changedMode) {
      modeStarted = now;
      hovered = -1;
      pointerX = dragOrigin = null;
      canvas.style.cursor = "";
    }
    if (next.scanKey && next.scanKey !== state.scanKey) scanStarted = now;
    if (next.selectedId !== state.selectedId || changedMode) {
      const idx = items.findIndex((item) => item.routeId === next.selectedId);
      if (idx >= 0) {
        selected = idx;
        if (changedMode || next.selectedId !== lastEmitted) browse = idx;
      }
    }
    state = next;
    updatePrint();
  }
  function fitCamera() {
    const aspect = width / height;
    const aboutHeight = Math.max(3.18 + .2 * pull, 4.83 / aspect);
    const libraryHeight = Math.max(4.45, 5.99 / aspect);
    const studying = state.mode === "detail" ? openMix : 0;
    const viewHeight = lerp(lerp(aboutHeight, libraryHeight, shelfMix), Math.max(2.92, 4.20 / aspect), studying);
    cameraAim.set(lerp(-.025 - .10 * pull, cabinetX - .04, shelfMix), lerp(1.23 - .46 * pull, 1.81, shelfMix), lerp(desktopZ - .18 + .42 * pull, cabinetZ + .12, shelfMix));
    if (studying) cameraAim.lerp(target.set(cabinetX - .28, 1.53, cabinetZ + 2.6), studying);
    cameraOffset.set(lerp(-.37 + .11 * pull, -.30, shelfMix), lerp(.34 + .32 * pull, .25 + .12 * studying, shelfMix), 1).normalize();
    camera.position.copy(cameraAim).addScaledVector(cameraOffset, viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
    camera.lookAt(cameraAim);
    camera.updateMatrixWorld();
  }

  function render(nowMS: number) {
    if (disposed) return;
    frame = requestAnimationFrame(render);
    if (document.hidden || !inView || !loaded) return;
    if ((state.reducedMotion || state.mode === "library" || state.mode === "detail") &&
      nowMS - lastDrawRequest > (state.reducedMotion ? 180 : 2100)) return;
    const t = nowMS / 1000;
    const dt = Math.min(.5, Math.max(0, t - (last || t - .016)));
    last = t;
    const reduced = state.reducedMotion;
    const age = Math.max(0, t - modeStarted);
    if (dragOrigin === null && nowMS - lastMotion > 130) browse = Math.round(browse);
    const oldFocus = focus;
    focus = reduced ? browse : damp(focus, browse, 11, dt);
    let shelfTarget = state.mode === "detail" || state.mode === "library" ? 1 : 0;
    if (state.mode === "returning") shelfTarget = smoothstep(age, .25, 1.32);
    shelfMix = reduced ? (state.mode === "returning" ? 1 : shelfTarget) : damp(shelfMix, shelfTarget, state.mode === "returning" ? 19 : 6.4, dt);
    const pullTarget = state.mode === "checkout" ? smoothstep(age, .20, .90) : 0;
    pull = reduced ? (state.mode === "checkout" ? 1 : 0) : damp(pull, pullTarget, 18, dt);
    tuck = reduced ? pull : damp(tuck, pull, 6.7, dt);
    const openTarget = state.mode === "checkout" ? (reduced ? 1 : smoothstep(age, .41, 1.08))
      : state.mode === "detail" ? (reduced ? 1 : smoothstep(age, .12, .68)) : 0;
    openMix = reduced ? openTarget : damp(openMix, openTarget, state.mode === "returning" ? 11 : 5.5, dt);
    fitCamera();
    cabinet.visible = shelfMix > .17;
    cabinetShadow.visible = cabinet.visible;
    desk.visible = shelfMix < .88;

    for (const book of books) {
      const d = book.index - focus;
      const distance = Math.abs(d);
      const selectedBook = book.index === selected;
      const inFan = distance < 4.05;
      const s = selectedBook ? openMix : 0;
      const carry = state.mode === "checkout" ? pull : s;
      const rippling = reduced ? 0 : clamp((focus - oldFocus) / Math.max(dt, .001) * .042, -.35, .35) * Math.exp(-distance * .48);
      book.wave = reduced ? 0 : damp(book.wave, rippling, 14 / (1 + distance * .32), dt);
      book.model.visible = shelfMix > .006 || (inFan && (selectedBook || tuck < .975));
      book.shadow.visible = book.model.visible && shelfMix < .3;
      if (!book.model.visible) continue;
      const bob = reduced ? 0 : Math.sin(t * 1.24 + book.index * .75) * .014;
      const clipped = clamp(d, -4.2, 4.2);
      local.set(clipped * .43, 1.29 + bob + .037 * distance, desktopZ - .31 * distance);
      const fanRotX = -.035 - .028 * Math.min(distance, 4);
      const fanRotY = .19 - .14 * clipped;
      const fanRotZ = -.065 - clipped * .059;
      if (selectedBook && carry > 0) {
        local.x = lerp(local.x, .34, carry);
        local.y = lerp(local.y, .37, carry) + .38 * Math.sin(Math.PI * carry);
        local.z += .50 * carry;
      } else if (tuck > 0 && !selectedBook) {
        local.x += (d < 0 ? -1 : 1) * tuck * 4.80;
        local.y -= .10 * tuck;
        local.z -= 1.90 * tuck;
      }
      shelfPos.copy(book.shelf);
      const category = items[book.index].group;
      const categoryFocus = state.category === category;
      const lift = book.index === hovered ? .57 : selectedBook ? .50 : categoryFocus ? .09 : 0;
      shelfPos.z += lift;
      shelfPos.y += lift * .09;
      if (state.mode === "detail" && s > 0) {
        shelfPos.x = lerp(shelfPos.x, cabinetX + .35, s);
        shelfPos.y = lerp(shelfPos.y, 1.61, s);
        shelfPos.z += 2.32 * s;
      }
      if (state.mode === "returning" && selectedBook) local.y += .41 * Math.sin(Math.PI * shelfMix);
      target.copy(local).lerp(shelfPos, shelfMix);
      const outOfFan = !inFan && shelfMix < .99;
      if (outOfFan) target.copy(shelfPos);
      const fast = reduced || !book.model.userData.placed;
      const weight = fast ? 1 : 1 - Math.exp(-14 * dt);
      book.model.position.lerp(target, weight);
      const isDetail = state.mode === "detail" ? s : 0;
      const l = outOfFan ? 1 : shelfMix;
      const rx = lerp(lerp(fanRotX, -1.48, s), lerp(-.012, -.28, isDetail), l);
      const ry = lerp(fanRotY * (1 - s) + book.wave, lerp(Math.PI / 2 - (selectedBook ? .27 : .065), -.19, isDetail), l);
      const rz = lerp(fanRotZ * (1 - s) + book.wave * .43, selectedBook ? -.025 : -.009, l);
      book.model.rotation.set(lerp(book.model.rotation.x, rx, weight), lerp(book.model.rotation.y, ry, weight), lerp(book.model.rotation.z, rz, weight), "YXZ");
      const scale = lerp(1, .80 + .18 * isDetail, l);
      book.model.scale.setScalar(scale);
      book.cover.rotation.y = -2.81 * s;
      book.paper.rotation.y = -.105 * s;
      book.shadow.position.set(book.model.position.x, deskSurface + .0008 + .00006 * book.index, book.model.position.z);
      book.shadow.scale.set(1.95 + .7 * s, 1.10 + .50 * s, 1);
      book.shadow.material.opacity = (.65 + s * .34) * (1 - shelfMix);
      book.model.userData.placed = true;
    }
    if (robot) {
      const float = reduced ? 0 : .037 * Math.sin(t * 1.52);
      const blink = reduced ? 1 : 1 - .91 * Math.exp(-Math.pow(((t + .83) % 4.9 - 2.31) / .065, 2));
      const scanAge = t - scanStarted;
      const scanning = state.mode === "checkout" && scanAge < 1.2 && state.scanTarget;
      // The robot peeks from the rear leaves, dips to the file, lifts it,
      // and only then floats aside as the cover spreads on the desk.
      const reach = state.mode === "checkout" ? (reduced ? 1 : smoothstep(age, .0, .35)) : openMix;
      const retreat = state.mode === "checkout" ? (reduced ? 1 : smoothstep(age, .55, 1.14)) : openMix;
      robotPos.set(lerp(lerp(.96, .47, reach), width < 530 ? -1.87 : -1.22, retreat),
        lerp(lerp(2.38, 1.94, reach), 1.00, retreat) + float + .18 * Math.sin(Math.PI * pull),
        desktopZ + lerp(lerp(-.42, .23, reach), .94, retreat));
      if (state.mode === "returning") robotPos.y += .12 * Math.sin(shelfMix * Math.PI);
      robot.position.copy(robotPos);
      robot.scale.setScalar(.40);
      robot.visible = shelfMix < .80 && state.mode !== "detail";
      robotShadow.visible = robot.visible;
      robotShadow.position.set(robotPos.x, deskSurface + .002, robotPos.z);
      robotShadow.scale.set(1.20, .75, 1);
      robotShadow.material.opacity = .38 * (1 - shelfMix);
      let yaw = -.64 - .31 * reach * (1 - retreat) + (reduced ? 0 : .08 * Math.sin(t * .78)), pitch = .08 + .34 * reach * (1 - retreat);
      if (openMix > .1) {
        target.set(.55, .96, desktopZ + 2.95);
        if (scanning) {
          const host = canvas.getBoundingClientRect(), mark = state.scanTarget!.getBoundingClientRect();
          point.set((mark.left + mark.width / 2 - host.left) / width * 2 - 1,
            1 - (mark.top + mark.height / 2 - host.top) / height * 2);
          ray.setFromCamera(point, camera);
          camera.getWorldDirection(direction);
          beamPlane.setFromNormalAndCoplanarPoint(direction, target);
          if (ray.ray.intersectPlane(beamPlane, scanEnd)) target.copy(scanEnd);
        }
        direction.copy(target).sub(robotPos);
        yaw = lerp(yaw, Math.atan2(direction.x, direction.z), openMix);
        pitch = lerp(pitch, -Math.atan2(direction.y, Math.hypot(direction.x, direction.z)), openMix);
      }
      robot.rotation.set(pitch, yaw, -.09 * (1 - openMix), "YXZ");
      for (const eye of eyes) eye.node.scale.y = eye.height * blink;
      robot.updateWorldMatrix(true, true);
      if (callbacks.onBeam && scanning && !reduced && eyes.length === 2) {
        eyes[0].node.getWorldPosition(target);
        eyes[1].node.getWorldPosition(scratch);
        target.add(scratch).multiplyScalar(.5).project(camera);
        callbacks.onBeam({ x: (target.x + 1) * width * .5, y: (1 - target.y) * height * .5 });
        beamVisible = true;
      } else if (beamVisible) {
        callbacks.onBeam?.(null);
        beamVisible = false;
      }
      beams.forEach((beam, i) => {
        beam.visible = Boolean(scanning && eyes[i] && !reduced);
        if (!beam.visible) return;
        eyes[i].node.getWorldPosition(scratch);
        direction.copy(scanEnd).sub(scratch);
        const length = direction.length();
        beam.position.copy(scratch).addScaledVector(direction, .5);
        beam.quaternion.setFromUnitVectors(up, direction.normalize());
        beam.scale.y = length;
        beam.material.opacity = .80 * smoothstep(scanAge, 0, .14) * (1 - smoothstep(scanAge, .60, 1.2));
      });
    }
    renderer.render(world, camera);
  }

  const loader = new GLTFLoader();
  void loader.loadAsync("/intro/lighter.glb").then(({ scene }) => {
    if (disposed) { releaseModel(scene); return; }
    robotSource = scene;
    const source = scene.getObjectByName("Robot");
    if (!source) return;
    robot = source.clone(true);
    robot.scale.setScalar(.4);
    robot.visible = false;
    eyes = (robot.getObjectByName("Eyes")?.children ?? []).filter((part) => part.name.startsWith("Green_eye"))
      .map((node) => ({ node, height: node.scale.y }));
    world.add(robot);
    lastDrawRequest = performance.now();
  }).catch(() => {});
  void loader.loadAsync("/archive/binder.glb").then(({ scene }) => {
    if (disposed) { releaseModel(scene); return; }
    binderSource = scene;
    items.forEach((item, index) => {
      const model = dressBinder(scene, item);
      const proxy = new THREE.Mesh(proxyGeometry, proxyMaterial);
      proxy.userData.index = index;
      proxy.visible = false;
      model.add(proxy);
      const group = Math.max(0, categories.findIndex((c) => c.name === item.group));
      const bay = bays[group];
      const peers = items.filter((i) => i.group === item.group);
      const order = peers.findIndex((i) => i.routeId === item.routeId);
      const step = Math.min(.33, (bay.width - .20) / Math.max(peers.length, 1));
      const sx = bay.x - .42 * bay.width + .15 + order * step;
      const shelf = new THREE.Vector3(cabinetX + sx, bay.y + .764, cabinetZ + .015 + .025 * Math.cos(index * .91));
      world.add(model);
      books.push({ model, proxy, index, cover: model.getObjectByName("CoverHinge")!, paper: model.getObjectByName("PaperHinge")!, shelf, shadow: shadow(), wave: 0 });
    });
    loaded = true;
    lastDrawRequest = performance.now();
    updatePrint();
    frame = requestAnimationFrame(render);
    callbacks.onReady();
  }).catch(() => { if (!disposed) callbacks.onError?.(); });

  return { setState, dispose() {
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    visibility.disconnect();
    canvas.removeEventListener("pointerdown", pointerDown);
    canvas.removeEventListener("pointermove", pointerMove);
    canvas.removeEventListener("pointerup", pointerUp);
    canvas.removeEventListener("pointercancel", pointerCancel);
    canvas.removeEventListener("pointerleave", pointerLeave);
    canvas.style.cursor = "";
    if (robotSource) releaseModel(robotSource);
    if (binderSource) releaseModel(binderSource);
    print.removeFromParent();
    printMaterial.map?.dispose();
    printMaterial.dispose();
    print.geometry.dispose();
    releaseModel(world);
    environment.dispose();
    renderer.dispose();
  } };
}
