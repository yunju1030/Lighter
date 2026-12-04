import {
  ACESFilmicToneMapping, Color, FogExp2, Group, MathUtils, Matrix3, Mesh,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, Raycaster, Scene,
  Sphere, SpotLight, Vector2, Vector3, WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import keys from "../../scene/camera.json";
import { createDiscovery } from "./mural-discovery";

const { clamp, damp, lerp, smoothstep } = MathUtils;
const fromBlender = ([x, y, z]: number[]) => new Vector3(x, z, -y);

const stations = keys.map(({ at, position, target, fov }) => ({
  at, position: fromBlender(position), target: fromBlender(target), fov,
}));

const noop = () => {};

function release(group: Group) {
  const materials = new Set<MeshStandardMaterial>();
  group.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    if (node.material instanceof MeshStandardMaterial) materials.add(node.material);
  });
  for (const material of materials) {
    for (const map of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap]) map?.dispose();
    material.dispose();
  }
}

export async function mountCave(canvas: HTMLCanvasElement, stage: HTMLElement, journey: HTMLElement, signal: AbortSignal) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance" });
  if (!gl) return noop;

  const mobile = matchMedia("(pointer: coarse)");
  const renderer = new WebGLRenderer({ canvas, context: gl });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = new Color(0x0b0a09);
  scene.fog = new FogExp2(0x100e0d, 0.027);

  const camera = new PerspectiveCamera(stations[0].fov, 1, 0.13, 88);
  const torch = new SpotLight(0xffaf64, 240, 15, 0.70, 0.88, 2);
  torch.castShadow = true;
  torch.shadow.mapSize.set(mobile.matches ? 512 : 1024, mobile.matches ? 512 : 1024);
  torch.shadow.camera.near = 0.22;
  torch.shadow.camera.far = 15;
  torch.shadow.normalBias = 0.027;
  torch.shadow.bias = -0.00015;
  scene.add(torch, torch.target);

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let cave: Group;
  try {
    const response = await fetch("/cave/lighter-cave.glb", { signal });
    if (!response.ok) throw new Error("Cave download failed");
    const content = await response.arrayBuffer();
    signal.throwIfAborted();
    cave = (await loader.parseAsync(content, "/cave/")).scene;
  } catch (error) {
    torch.dispose();
    renderer.dispose();
    throw error;
  }
  if (signal.aborted) {
    release(cave);
    torch.dispose();
    renderer.dispose();
    return noop;
  }

  const stone: Mesh[] = [];
  const sections = new Map<Mesh, Sphere>();
  const materials = new Set<MeshStandardMaterial>();
  const reveal: Mesh[] = [];
  const wallFill = new SpotLight(0xffca9d, 0, 7.7, .82, .88, 2);
  scene.add(wallFill, wallFill.target);
  const bounce = { value: 9.0 };
  let logo: MeshStandardMaterial | undefined;
  let mural: Group | undefined;
  let discovery: ReturnType<typeof createDiscovery> | undefined;

  function registerStone(node: Mesh, material: MeshStandardMaterial) {
    if (!node.geometry.hasAttribute("color")) return;
    stone.push(node);
    node.geometry.computeBoundingSphere();
    if (node.geometry.boundingSphere) {
      sections.set(node, node.geometry.boundingSphere.clone().applyMatrix4(node.matrixWorld));
    }
    node.receiveShadow = true;
    node.castShadow = true;
    if (materials.has(material)) return;
    materials.add(material);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.caveBounce = bounce;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float caveBounce;")
        .replace("#include <color_fragment>", "")
        .replace("#include <lights_fragment_end>", `
          irradiance += vColor.rgb * caveBounce;
          #include <lights_fragment_end>
        `);
    };
  }

  cave.updateMatrixWorld(true);
  cave.traverse((node) => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    if (/^Reveal.*(wordmark|sigil)/i.test(node.name)) {
      reveal.push(node);
      logo = node.material;
      return;
    }
    registerStone(node, node.material);
  });
  scene.add(cave);

  // Keep the original cave independent of the optional passage decoration.
  void fetch("/cave/side-mural.glb", { signal })
    .then(response => {
      if (!response.ok) throw new Error("Mural download failed");
      return response.arrayBuffer();
    })
    .then(content => loader.parseAsync(content, "/cave/"))
    .then(({ scene: decoration }) => {
      if (signal.aborted || disposed) {
        release(decoration);
        return;
      }
      mural = decoration;
      scene.add(decoration);
      decoration.updateMatrixWorld(true);
      decoration.traverse(node => {
        if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial) ||
          !/^Bedrock[_ ]0[45]$/.test(node.name)) return;
        const old = stone.findIndex(mesh => mesh.name === node.name);
        if (old < 0) return;
        stone[old].visible = false;
        sections.delete(stone[old]);
        stone.splice(old, 1);
        registerStone(node, node.material);
      });
      discovery = createDiscovery(decoration);
      if (discovery.target) {
        wallFill.position.copy(discovery.target).add(new Vector3(-2.72, 1.05, 1.02));
        wallFill.target.position.copy(discovery.target);
        wallFill.target.position.z += .50;
        journey.dataset.sideMural = "true";
      }
      queue();
    })
    .catch(() => {});

  const ray = new Raycaster(undefined, undefined, 0.13, 36);
  const pointer = new Vector2();
  const aim = new Vector2();
  const desiredLight = new Vector3();
  const desiredTarget = new Vector3();
  const offset = new Vector3();
  const look = new Vector3();
  const normal = new Vector3();
  const normalMatrix = new Matrix3();
  const onScreen = new Vector3();
  const tangent = new Vector3();
  let hasPointer = false;
  let progress = 0;
  let destination = 0;
  let last = 0;
  let lastSample = -100;
  let frameId = 0;
  let firstFrame = true;
  let disposed = false;
  let elapsed = 0;
  let pixelCap = 1.5;

  function queue() {
    if (!frameId && !disposed && !document.hidden) frameId = requestAnimationFrame(draw);
  }

  function readScroll() {
    const distance = journey.offsetHeight - stage.clientHeight;
    destination = distance > 0 ? clamp(-journey.getBoundingClientRect().top / distance, 0, 1) : 0;
    queue();
  }

  function resize() {
    const width = stage.clientWidth;
    const height = Math.max(stage.clientHeight, 1);
    camera.aspect = Math.max(width, 1) / height;
    renderer.setPixelRatio(Math.min(devicePixelRatio, mobile.matches ? 1.15 : pixelCap));
    renderer.setSize(width, height, false);
    readScroll();
  }

  function move(event: PointerEvent) {
    if (event.pointerType === "touch" || mobile.matches) return;
    const rect = stage.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    hasPointer = true;
    queue();
  }

  function resetPointer() {
    hasPointer = false;
    queue();
  }

  function sampleTorch() {
    ray.setFromCamera(aim, camera);
    const candidates = stone.filter((mesh) => {
      const bounds = sections.get(mesh);
      return !bounds || (camera.position.distanceTo(bounds.center) - bounds.radius < ray.far && ray.ray.intersectsSphere(bounds));
    });
    const hit = ray.intersectObjects(candidates, false)[0];
    if (hit?.face) {
      normal.copy(hit.face.normal).applyMatrix3(normalMatrix.getNormalMatrix(hit.object.matrixWorld)).normalize();
      desiredTarget.copy(hit.point);
      // Bring the lamp off the actual surface, back along the sightline.
      // The grazing offset retains visible relief and keeps it inside the cave.
      desiredLight.copy(hit.point).addScaledVector(ray.ray.direction, -clamp(hit.distance * 0.36, 1.6, 5.8));
      desiredLight.addScaledVector(normal, 0.32);
      tangent.set(-normal.z, 0, normal.x).normalize();
      desiredLight.addScaledVector(tangent, .58 * clamp(aim.x * 2, -1, 1));
      desiredLight.y += 0.32;
    } else {
      ray.ray.at(10, desiredTarget);
      ray.ray.at(3, desiredLight);
      desiredLight.y += 0.5;
    }
  }

  function draw(now: number) {
    frameId = 0;
    const dt = Math.min((now - last) / 1000, .045);
    last = now;

    progress = firstFrame ? destination : damp(progress, destination, 5.6, dt);
    if (Math.abs(progress - destination) < 0.00015) progress = destination;
    const i = Math.min(stations.length - 2, stations.findLastIndex((key) => key.at <= progress));
    const a = stations[i];
    const b = stations[i + 1];
    const t = (progress - a.at) / (b.at - a.at);
    // Interpolate displacement by neighboring tangents to keep speed continuous at the stations.
    const p = stations[Math.max(0, i - 1)];
    const n = stations[Math.min(stations.length - 1, i + 2)];
    const span = b.at - a.at;
    const t2 = t * t;
    const t3 = t2 * t;
    for (const [key, result] of [["position", camera.position], ["target", look]] as const) {
      result.copy(a[key]).multiplyScalar(2 * t3 - 3 * t2 + 1)
        .addScaledVector(b[key], -2 * t3 + 3 * t2)
        .addScaledVector(offset.subVectors(b[key], p[key]), (t3 - 2 * t2 + t) * span / (b.at - p.at))
        .addScaledVector(offset.subVectors(n[key], a[key]), (t3 - t2) * span / (n.at - a.at));
    }
    const fov = lerp(a.fov, b.fov, smoothstep(t, 0, 1));
    const portraitFov = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(19)) / camera.aspect));
    camera.fov = Math.max(fov, Math.min(102, portraitFov));
    const muralFocus = discovery?.target;
    const glance = muralFocus
      ? smoothstep(progress, .26, .43) * (1 - smoothstep(progress, .50, .65)) : 0;
    if (muralFocus) {
      camera.position.x -= glance * .70;
      look.lerp(muralFocus, glance * .88);
    }
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const unveiling = smoothstep(progress, .82, .98);
    onScreen.set(0, 0, 0);
    if (muralFocus) onScreen.copy(muralFocus).project(camera);
    const guide = smoothstep(glance, .15, .85);
    const px = hasPointer ? pointer.x : lerp(lerp(.51 * Math.cos(progress * 12), .08, unveiling), onScreen.x, guide);
    const py = hasPointer ? pointer.y : lerp(lerp(.08 - progress * .29, -.12, unveiling), onScreen.y, guide);
    aim.set(firstFrame ? px : damp(aim.x, px, 10, dt), firstFrame ? py : damp(aim.y, py, 10, dt));
    const moving = progress !== destination || Math.abs(aim.x - px) + Math.abs(aim.y - py) > .003;
    if (firstFrame || now - lastSample > (moving ? 31 : 64)) {
      sampleTorch();
      lastSample = now;
    }

    const phase = discovery?.update(now, desiredTarget, glance > .25 && Math.abs(onScreen.x) < 1);
    journey.toggleAttribute("data-mural-view", glance > .45);
    if (phase && journey.dataset.discovery !== phase) journey.dataset.discovery = phase;

    if (firstFrame) {
      torch.position.copy(desiredLight);
      torch.target.position.copy(desiredTarget);
    } else {
      torch.position.lerp(desiredLight, 1 - Math.exp(-dt * 8.5));
      torch.target.position.lerp(desiredTarget, 1 - Math.exp(-dt * 10));
    }

    wallFill.intensity = glance * (mobile.matches ? 99 : 115);
    torch.intensity = lerp(mobile.matches ? 240 : 315, 100, unveiling) * lerp(1, .37, glance);
    torch.angle = lerp(lerp(.69, .85, unveiling), .86, glance);
    bounce.value = lerp(9.0, 11.6, unveiling);
    for (const mesh of reveal) mesh.visible = unveiling > .015;
    if (logo) logo.emissiveIntensity = unveiling * 2.1;
    const actionOpacity = smoothstep(progress, .90, .98);
    journey.style.setProperty("--entry-opacity", actionOpacity.toFixed(3));
    journey.toggleAttribute("data-entry-ready", actionOpacity >= .75);
    renderer.render(scene, camera);
    if (firstFrame) {
      journey.dataset.live = "true";
      firstFrame = false;
    }
    if (dt > .036 && moving) elapsed += dt;
    else elapsed = Math.max(0, elapsed - dt);
    if (elapsed > .75 && pixelCap > 1) {
      pixelCap -= .25;
      elapsed = 0;
      resize();
    }
    if (moving || phase === "flight" || phase === "stirring" ||
      torch.position.distanceToSquared(desiredLight) > .002 || torch.target.position.distanceToSquared(desiredTarget) > .002) queue();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frameId);
    resizeObserver.disconnect();
    window.removeEventListener("scroll", readScroll);
    window.removeEventListener("pointermove", move);
    document.documentElement.removeEventListener("pointerleave", resetPointer);
    document.removeEventListener("visibilitychange", queue);
    canvas.removeEventListener("webglcontextlost", dispose);
    signal.removeEventListener("abort", dispose);
    delete journey.dataset.live;
    delete journey.dataset.discovery;
    delete journey.dataset.sideMural;
    journey.removeAttribute("data-mural-view");
    journey.removeAttribute("data-entry-ready");
    journey.style.removeProperty("--entry-opacity");
    torch.dispose();
    wallFill.dispose();
    release(cave);
    if (mural) release(mural);
    renderer.dispose();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);
  window.addEventListener("scroll", readScroll, { passive: true });
  window.addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", resetPointer);
  document.addEventListener("visibilitychange", queue);
  canvas.addEventListener("webglcontextlost", dispose);
  signal.addEventListener("abort", dispose, { once: true });
  resize();
  return dispose;
}
