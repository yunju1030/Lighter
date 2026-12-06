import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { lightRobotStudio, studioPixelRatio } from "../../lib/robot-studio";
import { flightWindow, registerFlightSource } from "./flight-source";
import { makePixelScreen } from "./pixel-screen";
import { desktopAreas, desktopGlassMedia, type DesktopAction, type DesktopRoute } from "./desktop-apps";

export type Point = { x: number; y: number };
export type Phase = "loading" | "idle" | "looking" | "entering" | "scanning" | "ready" | "launching" | "fallback";

const timing = {
  eyes: [.04, .27],
  reveal: [.72, 1.71],
  power: [1.65, 2],
  scan: [2, 3.04],
  beamOut: [3.04, 3.22],
  lookRelease: [3.22, 3.45],
  ready: 3.51,
  focus: [3.04, 3.51],
  lookAtGlass: [1.45, 1.92],
  parkRobot: [3.22, 3.51],
  portalEntry: 1.79,
  cameraThrough: [1.80, 2.25],
  launch: 2.33,
} as const;

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const ease = (value: number, interval: readonly [number, number]) => smoothstep(value, ...interval);
const decelerate = (value: number) => 1 - (1 - value) ** 3;
const glassWidth = 1.73;
const glassHeight = 1.252;
const glassCenter = .02;
const buttonLocal = new THREE.Vector3(0, glassCenter, .698);
const glassOutline = Array.from({ length: 64 }, (_, index) => {
  const angle = index * Math.PI / 32;
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  return new THREE.Vector2(
    Math.sign(x) * Math.abs(x) ** .45 * glassWidth / 2,
    Math.sign(y) * Math.abs(y) ** .45 * glassHeight / 2,
  );
});
const glassOff = new THREE.Color(0x111d30);
const glassOn = new THREE.Color(0x050c19);

function shadowTexture() {
  const size = 96;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(2 * x / (size - 1) - 1, 2 * y / (size - 1) - 1);
      const index = (x + size * y) * 4;
      pixels.set([52, 65, 87, Math.round(Math.max(0, Math.exp(-5 * distance ** 2) - .007) * 255)], index);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function contactTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const paint = canvas.getContext("2d")!;
  const glow = paint.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, "#f6ffff");
  glow.addColorStop(.15, "#b7f6ffff");
  glow.addColorStop(.4, "#43d4ff70");
  glow.addColorStop(1, "#26b6ff00");
  paint.fillStyle = glow;
  paint.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function release(model: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  model.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite) {
      if (!(object instanceof THREE.Sprite)) geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material);
      }
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

export function mountIntro(
  { canvas, button, glass, greeting }: {
    canvas: HTMLCanvasElement;
    button: HTMLButtonElement;
    glass: HTMLDivElement;
    greeting: HTMLParagraphElement;
  },
  onPhase: (phase: Phase) => void,
  onEnter: (point: Point) => void,
  onAction: (action: DesktopAction) => void,
) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const desktopViewport = window.matchMedia(desktopGlassMedia);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  const paper = new THREE.Color(getComputedStyle(canvas).getPropertyValue("--intro-paper").trim());
  renderer.setClearColor(paper, 0);
  const world = new THREE.Scene();
  const environment = lightRobotStudio(renderer, world);

  const shadowMap = shadowTexture();
  function addShadow(opacity: number) {
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, opacity, depthWrite: false, toneMapped: false }));
    shadow.rotation.x = -Math.PI / 2;
    world.add(shadow);
    return shadow;
  }
  const robotShadow = addShadow(.24);
  const crtShadow = addShadow(.33);
  const crtContact = addShadow(.24);
  crtContact.position.y = .002;

  const beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 8);
  const core = new THREE.MeshBasicMaterial({ color: 0x22bbef, transparent: true, depthWrite: false, toneMapped: false });
  const aura = new THREE.MeshBasicMaterial({ color: 0x64deff, transparent: true, depthWrite: false, toneMapped: false });
  const beams = Array.from({ length: 2 }, () => {
    const tube = new THREE.Mesh(beamGeometry, core);
    const halo = new THREE.Mesh(beamGeometry, aura);
    tube.scale.set(.008, 1, .008);
    halo.scale.set(.020, 1, .020);
    world.add(tube, halo);
    return [tube, halo];
  });
  const contactMap = contactTexture();
  const contact = new THREE.Sprite(new THREE.SpriteMaterial({
    map: contactMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  contact.scale.set(.25, .25, 1);
  const reflectedLight = new THREE.PointLight(0x3dc4ff, 0, 2.3, 2);
  world.add(contact, reflectedLight);
  const segments = 48;
  const scanPositions = new Float32Array((segments + 1) * 3);
  const scanGeometry = new THREE.BufferGeometry();
  const scanAttribute = new THREE.BufferAttribute(scanPositions, 3).setUsage(THREE.DynamicDrawUsage);
  scanGeometry.setAttribute("position", scanAttribute);
  const sweep = new THREE.Line(scanGeometry,
    new THREE.LineBasicMaterial({ color: 0x79eaff, transparent: true, depthWrite: false, toneMapped: false }));
  sweep.frustumCulled = false;
  world.add(sweep);

  const compactScreen = makePixelScreen();
  const tallScreen = makePixelScreen(true, wake);
  let width = 1;
  let height = 1;
  let frame: number | undefined;
  let disposed = false;
  let transferred = false;
  let painted = false;
  const returning = document.documentElement.dataset.robotDestination === "/";
  let unregisterFlight: (() => void) | undefined;
  let phase: Phase = "loading";
  let scrollProgress = 0;
  let launchAt: number | undefined;
  let route: DesktopRoute = null;
  let afterimageAt = -Infinity;
  let handoffStarted = false;
  let hoverAction: DesktopAction | null = null;
  let keyboardAction: DesktopAction | null = null;
  let mouse: Point | undefined;
  let hit: ((point: Point) => THREE.Vector2 | undefined) | undefined;
  let proximity = 0;
  let vortexBias = 0;
  let fingerDown: DesktopAction | null = null;

  function desktopAction(point: Point): DesktopAction | null {
    if (phase !== "ready" || !desktopViewport.matches) return null;
    const uv = hit?.(point);
    if (!uv) return null;
    const x = uv.x * 232;
    const y = uv.y * 174;
    return desktopAreas(route).find((area) =>
      !area.disabled && x >= area.x && x <= area.x + area.w && y >= area.y && y <= area.y + area.h)?.action ?? null;
  }

  function pointerMove(event: PointerEvent) {
    keyboardAction = null;
    mouse = { x: event.clientX, y: event.clientY };
    wake();
  }
  function pointerLeave() {
    mouse = undefined;
    fingerDown = null;
    wake();
  }
  function pointerDown(event: PointerEvent) {
    if (event.target instanceof Element && event.target.closest("button, a")) return;
    if (event.button === 0) fingerDown = desktopAction({ x: event.clientX, y: event.clientY });
  }
  function pointerUp(event: PointerEvent) {
    const action = desktopAction({ x: event.clientX, y: event.clientY });
    if (event.button === 0 && action && action === fingerDown) onAction(action);
    fingerDown = null;
  }

  const stage = canvas.parentElement!;
  stage.addEventListener("pointermove", pointerMove);
  stage.addEventListener("pointerleave", pointerLeave);
  stage.addEventListener("pointerdown", pointerDown);
  stage.addEventListener("pointerup", pointerUp);
  stage.addEventListener("pointercancel", pointerLeave);
  let buttonCenter: Point = { x: .5, y: .5 };
  let launchCenter: Point = buttonCenter;

  function handoff() {
    if (handoffStarted || disposed) return;
    handoffStarted = true;
    setPhase("launching");
    onEnter(launchCenter);
  }
  let draw: ((now: number) => void) | undefined;
  function wake() {
    if (frame !== undefined || !draw || transferred) return;
    frame = requestAnimationFrame((now) => {
      frame = undefined;
      if (!transferred) draw?.(now);
    });
  }

  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    draw = undefined;
  }

  const setPhase = (next: Phase) => {
    if (phase === next) return;
    phase = next;
    if (next === "fallback") {
      delete button.dataset.projected;
      button.removeAttribute("style");
      glass.style.visibility = "hidden";
    }
    if (next !== "ready" && next !== "launching") route = null;
    onPhase(next);
  };

  const resize = () => {
    const bounds = canvas.getBoundingClientRect();
    width = Math.max(1, bounds.width);
    height = Math.max(1, bounds.height);
    renderer.setPixelRatio(studioPixelRatio());
    renderer.setSize(width, height, false);
    wake();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  desktopViewport.addEventListener("change", wake);
  resize();

  const contextLost = (event: Event) => {
    event.preventDefault();
    glass.style.visibility = greeting.style.visibility = "hidden";
    stop();
    if (launchAt !== undefined) handoff();
    else setPhase("fallback");
  };
  canvas.addEventListener("webglcontextlost", contextLost);

  new GLTFLoader().load("/intro/lighter.glb", (gltf) => {
    if (disposed || phase === "fallback") {
      release(gltf.scene);
      return;
    }
    const arrival = THREE.AnimationClip.findByName(gltf.animations, "Arrival");
    const discovery = THREE.AnimationClip.findByName(gltf.animations, "Discovery");
    if (!arrival || !discovery) {
      release(gltf.scene);
      setPhase("fallback");
      return;
    }
    const arrivalDuration = arrival.duration;
    world.add(gltf.scene);
    const marker = (name: string) => gltf.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name))!;
    const turningPivot = marker("Robot turn");
    const model = marker("Robot");
    const eyes = marker("Eyes");
    const eyePieces = eyes.children.map((piece) => ({
      piece, x: piece.position.x, depth: piece.position.z, height: piece.scale.y,
    }));
    const emitters = eyes.children.filter((piece) => piece.name.startsWith("Green_eye"));
    const crt = marker("CRT");
    const screen = marker("Screen") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    const recess = marker("Glass recess");
    const bezel = marker("Thick molded bezel") as THREE.Mesh;
    const bezelPositions = bezel.geometry.getAttribute("position");
    const baseBezel = bezelPositions.clone();
    let glassScale = 1;
    function sizeGlass(scale: number) {
      if (glassScale === scale) return;
      glassScale = scale;
      for (const part of [screen, recess]) {
        part.scale.set(scale, scale, 1);
        part.position.y = glassCenter * (1 - scale);
      }
      // Widen the inside edge of the bezel without altering the outside silhouette or depth.
      for (let index = 0; index < bezelPositions.count; index++) {
        const z = baseBezel.getZ(index);
        const edgeScale = lerp(1, scale, smoothstep(z, .49, .563));
        bezelPositions.setXYZ(index, baseBezel.getX(index) * edgeScale,
          glassCenter + (baseBezel.getY(index) - glassCenter) * edgeScale, z);
      }
      bezelPositions.needsUpdate = true;
    }

    const diode = (marker("Power diode") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
    const camera = gltf.cameras[0] as THREE.PerspectiveCamera;
    const robot = new THREE.Group();
    world.add(robot);
    robot.add(turningPivot);
    const gazePivot = new THREE.Group();
    turningPivot.add(gazePivot);
    gazePivot.add(model);
    const gazeDirection = new THREE.Vector3();
    const gazeAngles = new THREE.Euler(0, 0, 0, "YXZ");
    const gazeRotation = new THREE.Quaternion();
    const pivotRotation = new THREE.Quaternion();
    const mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(arrival).setLoop(THREE.LoopOnce, 1).play().clampWhenFinished = true;
    const turnMixer = new THREE.AnimationMixer(turningPivot);
    const look = turnMixer.clipAction(discovery).play();
    look.paused = true;
    const turnDuration = discovery.duration;

    const home = marker("Robot home").position;
    const side = marker("Robot side").position;
    const crtRest = marker("CRT settled");
    const homeCamera = marker("Camera home").position;
    const pairCamera = marker("Camera pair").position;
    const homeAim = marker("Camera home target").position;
    const pairAim = marker("Camera pair target").position;
    const cameraAim = new THREE.Vector3();
    const buttonWorld = new THREE.Vector3();
    const projected = new THREE.Vector3();
    const edge = new THREE.Vector3();
    const vertical = new THREE.Vector3();
    const labelPoint = new THREE.Vector3();
    const focusCamera = new THREE.Vector3();
    const focusRobot = new THREE.Vector3();
    let projectedGlass = "";
    const beamSource = new THREE.Vector3();
    const beamTarget = new THREE.Vector3();
    const beamDelta = new THREE.Vector3();
    const beamDirection = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const exitCamera = new THREE.Vector3();
    let startTime: number | undefined;
    let arrivalFinished = false;
    const signal = { value: new THREE.Vector4(0, -1, 0, 0) };
    const transition = { value: new THREE.Vector4(0, 0, 0, 0) };
    const lightBand = { value: new THREE.Vector2(-1, 0) };
    const robotWake = { value: new THREE.Vector3(-1, .35, 0) };
    let signalOn = false;
    let tear = { start: 0, duration: 0, row: 0, width: 0, pixels: 0 };
    let pass = { start: 0, duration: 0, reverse: false, intensity: 0 };
    let previousGlassWidth = 680;

    function updateSignal(age: number, powered: boolean) {
      if (!powered) {
        signalOn = false;
        signal.value.set(age, -1, 0, 0);
        lightBand.value.set(-1, 0);
        return;
      }
      if (!signalOn || age > tear.start + tear.duration) {
        tear = {
          start: age + .65 + Math.random() * 2.85,
          duration: .075 + Math.random() * .115,
          row: .10 + Math.random() * .80,
          width: .003 + Math.random() * .006,
          pixels: (.85 + Math.random() * 1.0) * (Math.random() < .5 ? -1 : 1),
        };
      }
      if (!signalOn || age > pass.start + pass.duration) {
        pass = {
          start: age + (signalOn ? 2.9 : .8) + Math.random() * (signalOn ? 5.8 : 1.8),
          duration: 2.4 + Math.random() * 1.55,
          reverse: Math.random() < .36,
          intensity: .075 + Math.random() * .045,
        };
      }
      signalOn = true;
      const slip = clamp((age - tear.start) / tear.duration, 0, 1);
      const peak = Math.sin(Math.PI * slip);
      signal.value.set(age, tear.row, tear.pixels * peak / previousGlassWidth, peak > 0.0001 ? tear.width : 0);
      const travel = clamp((age - pass.start) / pass.duration, 0, 1);
      lightBand.value.set(lerp(-.2, 1.2, pass.reverse ? 1 - travel : travel),
        Math.sin(Math.PI * travel) * pass.intensity);
    }
    const previousPixels = { value: tallScreen.ghost };
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const robotPath = new THREE.Vector3();
    const pullPosition = new THREE.Vector3();
    const robotInPortal = new THREE.Vector3();
    let previousFrame = 0;
    hit = (point) => {
      if (!crt.visible) return;
      ndc.set(2 * point.x / width - 1, 1 - 2 * point.y / height);
      ray.setFromCamera(ndc, camera);
      const uv = ray.intersectObject(screen, false)[0]?.uv;
      if (uv && Math.abs(uv.y - signal.value.y) < signal.value.w) uv.x += signal.value.z;
      return uv;
    };
    const phosphorGlow = { value: 0 };
    const phosphorRaster = { value: new THREE.Vector2(1, 1) };
    screen.material.emissiveMap = compactScreen.texture;
    screen.material.onBeforeCompile = (shader) => {
      shader.uniforms.phosphorGlow = phosphorGlow;
      shader.uniforms.phosphorRaster = phosphorRaster;
      shader.uniforms.signal = signal;
      shader.uniforms.crtTransition = transition;
      shader.uniforms.glassBand = lightBand;
      shader.uniforms.robotWake = robotWake;
      shader.uniforms.previousPixels = previousPixels;
      shader.uniforms.crtBackdrop = { value: tallScreen.background };
      shader.fragmentShader = `uniform float phosphorGlow;
        uniform vec2 phosphorRaster;
        uniform vec4 signal;
        uniform vec4 crtTransition;
        uniform vec2 glassBand;
        uniform vec3 robotWake;
        uniform sampler2D previousPixels;
        uniform sampler2D crtBackdrop;
      ` + shader.fragmentShader.replace("#include <emissivemap_fragment>", `
        float portalAbsorption = 0.0;
        #ifdef USE_EMISSIVEMAP
          vec2 uv = vEmissiveMapUv;
          if (abs(uv.y - signal.y) < signal.w) uv.x += signal.z;
          vec2 delta = uv - .5;
          vec2 relative = delta * vec2(1.33, 1.0);
          float radius = length(relative);
          float theta = atan(relative.y, relative.x + .00001);
          float amount = crtTransition.x;
          float opening = crtTransition.y;
          float bias = crtTransition.w;
          float side = smoothstep(-.29, .29, relative.x) * 2.0 - 1.0;
          float sidedness = 1.0 + bias * side * .64;
          float textGuard = max(smoothstep(.233, .265, abs(delta.x)), smoothstep(.076, .104, abs(delta.y)));
          float edgeWeight = (1.0 - smoothstep(.09, .40 + bias * side * .045, radius));
          float pull = edgeWeight * (amount * sidedness + opening * .58) * (opening > 0.0 ? 1.0 : textGuard);
          float towardRobot = max(dot(vec2(cos(theta), sin(theta)), robotWake.xy), 0.0);
          float tail = towardRobot * towardRobot * towardRobot * robotWake.z;
          // Narrow waves sample only the wallpaper, bending the raster without duplicating the title.
          float refraction = radius * 93.0 + theta * 2.7 + signal.x * 1.65;
          float ripple = .009 * sin(refraction) + .004 * sin(refraction * 1.93 - theta * 3.0);
          float turn = pull * (.68 + .38 * edgeWeight) + ripple * pull * 4.0;
          float shift = radius * (1.0 + .32 * pull + .30 * tail * pull) + ripple * pull;
          vec2 wrapped = vec2(cos(theta + turn), sin(theta + turn)) * shift;
          uv += (wrapped - relative) / vec2(1.33, 1.0);
          vec3 color = texture2D(emissiveMap, uv).rgb;
          float wallpaperOnly = phosphorGlow > 0.0 ? smoothstep(.0005, .009, pull) * (opening > 0.0 ? 1.0 : textGuard) : 0.0;
          if (wallpaperOnly > 0.0) {
            color = mix(color, texture2D(crtBackdrop, uv).rgb, wallpaperOnly);
          }
          if (phosphorGlow > 0.0) {
            vec2 glowOffset = vec2(1.25 / 696.0, 1.25 / 522.0);
            vec3 adjacent = .5 * (texture2D(emissiveMap, uv + glowOffset).rgb +
              texture2D(emissiveMap, uv - glowOffset).rgb);
            color += phosphorGlow * (1.0 - wallpaperOnly) * max(adjacent - vec3(.62), vec3(0.0));
            float warpRows = (uv.y - vEmissiveMapUv.y) * phosphorRaster.y / phosphorRaster.x * .42;
            float screenRow = (phosphorRaster.y - gl_FragCoord.y) / phosphorRaster.x + warpRows;
            float scanline = 1.0 - step(1.0, mod(screenRow, 3.0));
            float bandDistance = (uv.y - glassBand.x) * 6.8;
            float band = exp(-bandDistance * bandDistance);
            color *= 1.0 - .083 * scanline;
            color = mix(color, vec3(.22, .47, .75), band * glassBand.y);
            if (crtTransition.z > 0.0) {
              color = mix(color, texture2D(previousPixels, uv).rgb, crtTransition.z);
            }
          }
          if (amount > 0.0 && opening == 0.0) {
            float crest = smoothstep(.89, 1.0, sin(refraction));
            float fleck = smoothstep(.72, .98, sin(theta * 16.0 + radius * 31.0));
            color = mix(color, vec3(.53, .68, .73), crest * fleck * pull * .13);
          }
          if (opening > 0.0) {
            float angle = theta + .63 * log(radius + .065) + signal.x * .76;
            float tornEdge = pow(max(cos(theta - 2.38), 0.0), 6.0);
            float contour = 1.0 + .12 * sin(angle * 2.0) + .055 * cos(angle * 3.0 + .6) +
              .34 * tornEdge + .12 * bias * side;
            float boundary = (.012 + opening * .79) * contour + .126 * tail;
            float edgeDistance = radius - boundary;
            portalAbsorption = 1.0 - smoothstep(-.009, .010, edgeDistance);

            // Separate broken strands turn at slightly different rates around the darker opening.
            vec3 sheen = vec3(0.0);
            for (int i = 0; i < 8; i++) {
              float lane = float(i);
              float phase = theta + (1.18 + lane * .108) * log(radius + .055) +
                signal.x * (.67 + lane * .101) + lane * 1.764;
              float extension = tail * (.012 + lane * .009);
              float strand = .006 + lane * .014 + extension +
                (.012 + lane * .0014) * sin(phase * 2.0) + .006 * cos(phase * 4.0 + lane);
              float width = .0013 + .0018 * (.5 + .5 * sin(lane * 2.31));
              float thread = 1.0 - smoothstep(width, width + .0029, abs(edgeDistance - strand));
              float grain = .60 * sin(phase * (3.0 + mod(lane, 3.0))) +
                .29 * sin(phase * 13.0 + lane) + .11 * cos(phase * 29.0);
              float fragments = smoothstep(-.21, .34, grain);
              float glint = smoothstep(.68, .97, sin(phase * 12.0 + lane * 2.0));
              float cyan = smoothstep(.89, .997, sin(phase * 9.0 - lane * 3.2)) * (lane / 7.0) * glint;
              vec3 silver = mix(vec3(.20, .225, .26), vec3(.72, .76, .79), .31 + glint * .69);
              silver = mix(silver, vec3(.42, .74, .83), cyan * .46);
              sheen += silver * thread * fragments * (.92 - lane * .071);
            }
            float veil = exp(-abs(edgeDistance - .043) * 28.0) * (.55 + .45 * sin(angle * 5.0));
            color = mix(color, color * vec3(.76, .81, .86), veil * .19);
            color += sheen * (1.0 - portalAbsorption) * smoothstep(0.0, .055, opening);
          }
          totalEmissiveRadiance *= color;
        #endif
      `).replace("#include <opaque_fragment>", `
        outgoingLight = mix(outgoingLight, vec3(.00012, .00016, .00023), portalAbsorption);
        #include <opaque_fragment>
      `);

    };
    screen.material.roughness = .24;
    screen.material.clearcoatRoughness = .27;
    screen.material.envMapIntensity = .42;
    screen.material.needsUpdate = true;
    diode.emissive.set(0x43b7ff);
    setPhase("idle");

    function scanSample(target: THREE.Vector3, x: number, y: number) {
      const radius = ((Math.abs(x) / (glassWidth / 2)) ** (2 / .45) +
        (Math.abs(y) / (glassHeight / 2)) ** (2 / .45)) ** (.45 / 2);
      const depth = .704 - .109 * radius ** 3.45;
      target.set(x * glassScale, y * glassScale + glassCenter, depth).applyMatrix4(crt.matrixWorld);
    }

    function render(now: number) {
      startTime ??= returning ? now - arrivalDuration * 1000 : now;
      const age = Math.max(0, (now - startTime) / 1000);
      const dt = previousFrame ? Math.min(.05, (now - previousFrame) / 1000) : 0;
      previousFrame = now;
      const landed = age >= arrivalDuration || reduced;
      // Scroll sets the scene pose. The paused scene only animates the robot's idle layer.
      const cue = (landed ? scrollProgress : 0) * timing.ready;
      const launchTime = launchAt === undefined ? -1 : (now - launchAt) / 1000;
      const dive = ease(launchTime, [0, timing.launch]);
      const approach = ease(launchTime, timing.cameraThrough);
      const flee = ease(launchTime, [.25, .78]);
      const facingOut = ease(launchTime, [.20, .54]);
      const tug = ease(launchTime, [1.08, 1.23]) * (1 - ease(launchTime, [1.25, 1.43]));
      const desktop = desktopViewport.matches;
      const focus = desktop ? ease(cue, timing.focus) : 0;
      const park = desktop ? ease(cue, timing.parkRobot) : 0;
      const enter = ease(cue, timing.reveal);
      const slide = ease(cue, [.55, 1.58]);
      const recognize = ease(cue, timing.eyes);
      const scan = clamp((cue - timing.scan[0]) / (timing.scan[1] - timing.scan[0]), 0, 1);
      const power = ease(cue, timing.power);
      const settled = ease(cue, timing.lookRelease);
      const scanActive = cue >= timing.scan[0] && cue < timing.beamOut[1] && !reduced;
      const ready = cue >= timing.ready || Boolean(route && cue >= timing.ready * .80);

      if (launchAt === undefined) {
        setPhase(ready ? "ready" : cue >= timing.power[0] ? "scanning" :
          cue >= timing.reveal[0] ? "entering" : cue > 0 ? "looking" : "idle");
      }

      if (!arrivalFinished) {
        const elapsed = landed ? arrivalDuration : age;
        mixer.update(elapsed - mixer.time);
        arrivalFinished = landed;
      }
      const aspect = width / height;
      const portrait = 1 - smoothstep(aspect, .54, .91);
      // Fit the enlarged pair with prop spacing instead of changing the camera.
      const pairFit = lerp(.78, 1, smoothstep(aspect, .84, 1.6));
      const compactPair = (1 - smoothstep(aspect, 1, 1.5)) * (1 - portrait);
      const desktopFit = Math.min(1, aspect / 1.48);
      const robotScale = desktop
        ? lerp(1, lerp(.88, .385, park) * desktopFit, slide)
        : lerp(1, lerp(.815, .865, portrait) * pairFit, slide);
      const idleTime = age - arrivalDuration;
      const idleWeight = !reduced && landed && launchAt === undefined ? 1 : 0;
      const waiting = Math.max(1 - ease(cue, [.025, .18]), settled);
      const bob = (Math.sin(idleTime * 2.38) + .19 * Math.sin(idleTime * 4.76)) * .031;
      const hopTime = (idleTime + .8) % 5.6;
      const hop = ease(hopTime, [4.03, 4.23]) * (1 - ease(hopTime, [4.23, 4.57]));
      const settle = ease(hopTime, [4.42, 4.56]) * (1 - ease(hopTime, [4.56, 4.79]));
      const blink = ease(hopTime, [4.60, 4.67]) * (1 - ease(hopTime, [4.67, 4.76]));
      const monitorX = desktop ? 1.27 * desktopFit : crtRest.position.x + lerp(-.18, .05, portrait) - .23 * compactPair;
      robot.scale.setScalar(robotScale);
      robot.position.copy(home).lerp(side, slide);
      if (desktop) {
        robot.position.x = lerp(home.x, -3.76 * desktopFit, slide);
        robot.position.y = lerp(home.y, 1.75 * desktopFit, slide);
        const parkZ = 4.25;
        const halfView = (9.9 + .65 - parkZ) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        focusRobot.set(monitorX - halfView * aspect * .74, 1.87 * desktopFit, parkZ);
        robot.position.lerp(focusRobot, park);
        robot.position.y += .17 * Math.sin(Math.PI * park);
      } else {
        robot.position.x -= (lerp(1.27, .41, portrait) - .46 * compactPair) * slide;
        robot.position.y += portrait * slide * .27;
      }
      robot.position.y += idleWeight * (bob + waiting * (.098 * hop - .023 * settle));
      robot.rotation.y = 0;
      robot.visible = true;
      look.time = Math.min(cue, timing.scan[0]) + (turnDuration - timing.scan[0]) * settled;
      turnMixer.update(0);
      robot.rotation.z = -.085 * Math.sin(slide * Math.PI) - .14 * proximity - .12 * ease(launchTime, [0, .18]) +
        idleWeight * waiting * (.019 * hop - .012 * settle);
      eyes.position.x = .121 * recognize * (1 - ease(cue, [.39, .94]));
      // The eyes stay aimed at the glass while scanning and inherit the robot's small hover.
      for (const { piece, x, depth, height: eyeHeight } of eyePieces) {
        piece.position.z = depth - .18 * ((x + eyes.position.x) ** 2 - x ** 2);
        piece.scale.y = eyeHeight * (1 - .91 * blink * waiting * idleWeight);
      }
      eyes.position.y = -.028 * ease(cue, [1.66, 1.98]) * (1 - settled);

      crt.visible = cue >= timing.reveal[0];
      sizeGlass(desktop ? 1.10 : 1);
      if (desktop) crt.scale.set(2.76 * desktopFit, 2.84 * desktopFit, 1.23 * desktopFit);
      else crt.scale.set(2.48 * pairFit, lerp(1.32, 1.50, portrait) * pairFit, 1.05 * pairFit);
      const rightEdge = Math.max(6, (desktop ? 4.3 : 3.3) + aspect * 10.6 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      crt.position.copy(crtRest.position);
      crt.position.x = lerp(rightEdge, monitorX, decelerate(enter));
      crt.position.y *= crt.scale.y;
      const yaw = desktop ? lerp(-.36, -.20, focus) : crtRest.rotation.y;
      crt.rotation.y = lerp(-.51, yaw, enter) - .085 * dive;
      crt.updateMatrixWorld(true);
      buttonWorld.copy(buttonLocal);
      crt.localToWorld(buttonWorld);
      if (launchAt !== undefined) {
        // Retreat, lose momentum, then slide backward before the final pull accelerates.
        const finalPull = clamp((launchTime - 1.48) / (timing.portalEntry - 1.48), 0, 1);
        const drag = .66 * ease(launchTime, [.80, 1.47]) + .34 * finalPull ** 1.8;
        robotPath.copy(robot.position).sub(buttonWorld);
        robotPath.y = 0;
        robotPath.normalize();
        robotInPortal.copy(robot.position).addScaledVector(robotPath, .63 * flee);
        robotInPortal.y += .075 * Math.sin(flee * Math.PI) + .22 * Math.sin(drag * Math.PI);
        robotInPortal.z += .12 * tug;
        robot.position.copy(robotInPortal).lerp(buttonWorld, drag);
        robot.position.x -= .085 * tug;
        robot.scale.multiplyScalar(1 - .52 * ease(finalPull, [.32, 1]));
        robot.visible = launchTime < timing.portalEntry;
      }

      const rx = glassWidth / 2;
      const ry = glassHeight / 2;
      const scanY = lerp(ry, -ry, scan);
      const scanHalfWidth = rx * (1 - (Math.abs(scanY) / ry) ** (2 / .45)) ** (.45 / 2);
      const hitIndex = Math.round(segments * .45);
      scanSample(beamTarget, lerp(-scanHalfWidth, scanHalfWidth, hitIndex / segments), scanY);
      gazePivot.quaternion.identity();
      if (launchAt !== undefined || desktop && cue > timing.lookAtGlass[0]) {
        // The authored turn leads into a world-space aim at the same point the beams hit.
        gazeDirection.copy(beamTarget).lerp(buttonWorld, launchAt !== undefined ? 1 : park).sub(robot.position);
        gazeDirection.y -= .09 * robotScale;
        const bracing = ease(launchTime, [0, .10]) * (1 - ease(launchTime, [.13, .26]));
        const pitch = -Math.atan2(gazeDirection.y, Math.hypot(gazeDirection.x, gazeDirection.z));
        gazeAngles.set(lerp(pitch, -.11, facingOut) - .075 * proximity - .12 * bracing + .19 * tug,
          Math.atan2(gazeDirection.x, gazeDirection.z) - Math.PI * facingOut + .44 * tug,
          -.16 * proximity - .17 * bracing + .28 * tug + .18 * Math.sin(flee * Math.PI));
        gazeRotation.setFromEuler(gazeAngles);
        turningPivot.getWorldQuaternion(pivotRotation).invert().multiply(gazeRotation);
        gazePivot.quaternion.slerp(pivotRotation, ease(cue, timing.lookAtGlass));
      }

      const pixelScreen = desktop ? tallScreen : compactScreen;
      screen.material.emissiveMap = pixelScreen.texture;
      const analog = desktop && power > .05 && !reduced;
      updateSignal(age, analog);
      const afterimage = analog ? Math.max(0, 1 - (now - afterimageAt) / 150) : 0;
      pixelScreen.draw(scan, ready, ready && launchAt === undefined && (hoverAction === "start" || button.matches(":focus-visible")),
        desktop ? route : null, keyboardAction ?? hoverAction);
      const opening = .19 * ease(launchTime, [.04, .55]) + .21 * ease(launchTime, [.72, 1.7]) +
        .60 * ease(launchTime, [1.72, 2.26]);
      transition.value.set(desktop && !route ? proximity : 0, opening, .15 * afterimage, vortexBias);
      screen.material.color.copy(glassOff).lerp(glassOn, power);
      screen.material.emissive.setRGB(lerp(.5, 1, power), lerp(.7, 1, power), 1);
      screen.material.emissiveIntensity = .04 + power * 1.05;
      screen.material.envMapIntensity = lerp(.42, .24, focus);
      screen.material.clearcoat = lerp(.5, .33, focus);
      phosphorGlow.value = desktop ? .095 * power : 0;
      phosphorRaster.value.set(renderer.getPixelRatio(), canvas.height);
      diode.emissiveIntensity = power * 1.8;

      robotShadow.position.x = robot.position.x;
      robotShadow.position.z = robot.position.z - .15;
      const floatHeight = robot.position.y - home.y + model.position.y;
      robotShadow.scale.set((2.58 + .55 * floatHeight) * robotScale, (1.58 + .55 * floatHeight) * robotScale, 1);
      robotShadow.material.opacity = clamp(.26 - floatHeight * .16, .07, .34) * (1 - dive);
      crtShadow.visible = crtContact.visible = crt.visible;
      crtShadow.position.set(crt.position.x + .19, .001, crt.position.z - .12);
      crtShadow.scale.set(3.92 * crt.scale.x, 2.63 * crt.scale.z, 1);
      crtContact.position.set(crt.position.x, .002, crt.position.z - .11);
      crtContact.scale.set(2.8 * crt.scale.x, 1.79 * crt.scale.z, 1);

      sweep.visible = contact.visible = scanActive;
      for (const pair of beams) for (const beam of pair) beam.visible = scanActive;
      reflectedLight.intensity = 0;
      if (scanActive) {
        const beamFade = ease(scan, [0, .027]) * (1 - ease(cue, timing.beamOut));
        core.opacity = beamFade;
        aura.opacity = .27 * beamFade;
        sweep.material.opacity = beamFade;
        contact.material.opacity = .91 * beamFade;
        for (let index = 0; index <= segments; index++) {
          const x = lerp(-scanHalfWidth, scanHalfWidth, index / segments);
          scanSample(projected, x, scanY);
          scanAttribute.setXYZ(index, projected.x, projected.y, projected.z);
        }
        scanAttribute.needsUpdate = true;
        contact.position.copy(beamTarget);
        contact.position.z += .015;
        reflectedLight.position.copy(beamTarget);
        reflectedLight.position.z += .23;
        reflectedLight.intensity = (desktop ? .14 : .25) * beamFade;
        for (const [index, emitter] of emitters.entries()) {
          const eyeOffset = desktop ? .55 : .38;
          emitter.localToWorld(beamSource.set(0, index === 0 ? eyeOffset : -eyeOffset, desktop ? .84 : .94));
          beamDelta.subVectors(beamTarget, beamSource);
          beamDirection.copy(beamDelta).normalize();
          for (const beam of beams[index]) {
            beam.position.copy(beamSource).addScaledVector(beamDelta, .5);
            beam.scale.y = beamDelta.length();
            beam.quaternion.setFromUnitVectors(up, beamDirection);
          }
        }
      }

      const camMove = ease(cue, [.67, 1.85]);
      camera.clearViewOffset();
      camera.aspect = aspect;
      camera.position.copy(homeCamera).lerp(pairCamera, camMove);
      cameraAim.copy(homeAim).lerp(pairAim, camMove);
      camera.position.z *= Math.max(1, lerp(.62, .98, camMove) / aspect);
      if (desktop) {
        camera.position.y += camMove * 1.36 * desktopFit;
        camera.position.z += camMove * 1.25;
        cameraAim.y += camMove * 1.32 * desktopFit;
        focusCamera.copy(buttonWorld).add(labelPoint.set(.12, .56 * desktopFit, 9.9));
        camera.position.lerp(focusCamera, focus);
        cameraAim.lerp(buttonWorld, focus);
      } else {
        camera.position.y += portrait * camMove * .24;
        cameraAim.y += portrait * camMove * .09;
      }
      exitCamera.copy(buttonWorld);
      exitCamera.z -= .68;
      camera.position.lerp(exitCamera, approach);
      pullPosition.copy(buttonWorld);
      pullPosition.z -= 2.3;
      cameraAim.lerp(pullPosition, approach);
      camera.lookAt(cameraAim);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      projected.copy(buttonWorld).project(camera);
      if (launchAt !== undefined && approach < .85) {
        const xOffset = ((1 + projected.x) / 2 - launchCenter.x) * width;
        const yOffset = ((1 - projected.y) / 2 - launchCenter.y) * height;
        camera.setViewOffset(width, height, xOffset, yOffset, width, height);
        projected.copy(buttonWorld).project(camera);
      }
      buttonCenter = { x: (1 + projected.x) / 2, y: (1 - projected.y) / 2 };
      if (launchAt !== undefined && launchTime < timing.portalEntry) {
        labelPoint.copy(robot.position).project(camera);
        const dx = (labelPoint.x - projected.x) * .665;
        const dy = (projected.y - labelPoint.y) * .5;
        const reach = Math.hypot(dx, dy);
        if (reach > .012) {
          robotWake.value.x = dx / reach;
          robotWake.value.y = dy / reach;
        }
        const tension = ease(launchTime, [.25, .80]) * (1 - ease(launchTime, [1.54, timing.portalEntry]));
        robotWake.value.z = tension * smoothstep(reach, .01, .32);
      } else {
        robotWake.value.z = 0;
      }

      const greet = launchAt === undefined
        ? (1 - ease(cue, [.02, .38])) * (reduced ? 1 : ease(age, [.30, .63]))
        : 0;
      greeting.style.visibility = greet > 0 ? "visible" : "hidden";
      if (greet > 0) {
        const drift = reduced ? 0 : .018 * Math.sin(age * 1.16);
        labelPoint.copy(home).add(gazeDirection.set(0, 1.17 + drift, 0)).project(camera);
        greeting.style.left = `${(1 + labelPoint.x) * 50}%`;
        greeting.style.top = `${(1 - labelPoint.y) * 50}%`;
        greeting.style.opacity = String(greet);
      }
      const glassInteractive = desktop && crt.visible && launchAt === undefined;
      glass.style.visibility = glassInteractive ? "visible" : "hidden";
      if (glassInteractive) {
        const key = `${cue}:${width}:${height}`;
        if (projectedGlass !== key) {
          projectedGlass = key;
          // The clipped hit area follows the projected edge of the curved glass.
          glass.style.clipPath = `polygon(${glassOutline.map(({ x, y }) => {
            labelPoint.set(x * glassScale, y * glassScale + glassCenter, .583).applyMatrix4(crt.matrixWorld).project(camera);
            return `${((1 + labelPoint.x) * 50).toFixed(3)}% ${((1 - labelPoint.y) * 50).toFixed(3)}%`;
          }).join(", ")})`;
        }
      }

      if (ready) {
        const { buttonPixels } = pixelScreen;
        edge.copy(buttonLocal).setX(glassWidth * glassScale * buttonPixels.width / (2 * buttonPixels.screenWidth))
          .applyMatrix4(crt.matrixWorld).project(camera);
        vertical.copy(buttonLocal).setY(glassCenter + glassHeight * glassScale * buttonPixels.height / (2 * buttonPixels.screenHeight))
          .applyMatrix4(crt.matrixWorld).project(camera);
        const displayWidth = Math.abs(edge.x - projected.x) * width;
        const displayHeight = Math.abs(vertical.y - projected.y) * height;
        if (launchAt === undefined) previousGlassWidth = Math.max(390, displayWidth * buttonPixels.screenWidth / buttonPixels.width);
        button.dataset.projected = "true";
        button.style.width = `${displayWidth}px`;
        button.style.height = `${displayHeight}px`;
        button.style.left = `${buttonCenter.x * 100}%`;
        button.style.top = `${buttonCenter.y * 100}%`;
        const shear = Math.atan2((edge.y - projected.y) * height, (edge.x - projected.x) * width);
        const tip = Math.atan2((vertical.x - projected.x) * width, (vertical.y - projected.y) * height);
        const planeTransform = `translate(-50%, -50%) skew(${-tip}rad, ${-shear}rad)`;
        button.style.transform = planeTransform;

      }
      button.style.opacity = String(1 - ease(launchTime, [.04, .32]));
      canvas.style.opacity = String(1 - ease(launchTime, [2.12, 2.30]));
      if (desktop && ready && launchAt === undefined) {
        const target = mouse ? desktopAction(mouse) : null;
        if (reduced && target !== hoverAction) wake();
        hoverAction = target;
        const uv = mouse && !route ? hit?.(mouse) : undefined;
        const radius = uv ? Math.hypot((uv.x - .5) * 1.33, uv.y - .5) : 1;
        const near = reduced ? 0 : 1 - smoothstep(radius, .12, .37);
        const follow = 1 - Math.exp(-dt * 10);
        proximity = lerp(proximity, near, follow);
        vortexBias = lerp(vortexBias, uv ? clamp((uv.x - .5) * 5.2, -1, 1) : 0, follow);
        glass.style.cursor = hoverAction ? 'url("/intro/cursor-hand.png") 10 2, pointer' : "";
      } else {
        hoverAction = null;
        proximity = lerp(proximity, 0, 1 - Math.exp(-dt * 10));
      }
      if (document.documentElement.dataset.robotDestination) robot.visible = false;
      renderer.render(world, camera);
      painted = true;

      if (launchTime >= timing.launch) handoff();
      else if (!reduced || launchAt !== undefined) wake();
    }

    unregisterFlight = registerFlightSource(() => {
      if (!painted || disposed || transferred || phase === "launching" || phase === "fallback") return;
      const rect = canvas.getBoundingClientRect();
      const position = model.getWorldPosition(new THREE.Vector3());
      const projected = position.clone().project(camera);
      const view = position.applyMatrix4(camera.matrixWorldInverse);
      const scale = model.getWorldScale(new THREE.Vector3()).x;
      const depth = -view.z / scale;
      if (depth <= 0 || !Number.isFinite(depth)) return;
      return {
        x: rect.left + (projected.x + 1) * rect.width / 2,
        y: rect.top + (1 - projected.y) * rect.height / 2,
        size: rect.height * camera.projectionMatrix.elements[5] * flightWindow / (2 * depth),
        depth, offsetX: view.x / scale, offsetY: view.y / scale,
        orientation: camera.getWorldQuaternion(new THREE.Quaternion()).invert()
          .multiply(model.getWorldQuaternion(new THREE.Quaternion())),
        model,
        transfer() {
          transferred = true;
          stage.dataset.archiveDeparting = "";
          robot.visible = robotShadow.visible = false;
          beams.flat().forEach((part) => { part.visible = false; });
          renderer.render(world, camera);
          const plate = document.createElement("canvas");
          plate.width = canvas.width;
          plate.height = canvas.height;
          plate.getContext("2d")?.drawImage(canvas, 0, 0);
          plate.style.backgroundImage = getComputedStyle(stage).backgroundImage;
          canvas.after(plate);
          return plate;
        },
        restore() {
          transferred = false;
          delete stage.dataset.archiveDeparting;
          if (!disposed) {
            robot.visible = robotShadow.visible = true;
            renderer.render(world, camera);
            wake();
          }
        },
      };
    });
    draw = render;
    wake();
  }, undefined, (error) => {
    if (!disposed) {
      console.warn("Lighter 3D scene could not be loaded.", error);
      setPhase("fallback");
    }
  });

  return {
    setExplorer(next: DesktopRoute) {
      if (route === next) return;
      if (route?.app !== next?.app) {
        afterimageAt = performance.now();
        keyboardAction = null;
      }
      route = next;
      if (route !== null) proximity = 0;
      wake();
    },
    focusDesktop(action: DesktopAction | null) {
      keyboardAction = action;
      wake();
    },
    seek(progress: number) {
      if (launchAt !== undefined) return;
      scrollProgress = clamp(progress, 0, 1);
      wake();
    },
    launch() {
      if (handoffStarted || launchAt !== undefined) return;
      if (phase === "fallback" || (!route && phase === "ready" && scrollProgress >= 1 && reduced)) {
        launchCenter = buttonCenter;
        handoff();
      } else if (!route && phase === "ready" && scrollProgress >= 1) {
        launchCenter = buttonCenter;
        launchAt = performance.now();
        setPhase("launching");
        wake();
      }
    },
    dispose() {
      disposed = true;
      unregisterFlight?.();
      stop();
      observer.disconnect();
      desktopViewport.removeEventListener("change", wake);
      canvas.removeEventListener("webglcontextlost", contextLost);
      stage.removeEventListener("pointermove", pointerMove);
      stage.removeEventListener("pointerleave", pointerLeave);
      stage.removeEventListener("pointerdown", pointerDown);
      stage.removeEventListener("pointerup", pointerUp);
      stage.removeEventListener("pointercancel", pointerLeave);
      release(world);
      shadowMap.dispose();
      compactScreen.texture.dispose();
      compactScreen.ghost.dispose();
      compactScreen.background.dispose();
      tallScreen.texture.dispose();
      tallScreen.ghost.dispose();
      tallScreen.background.dispose();
      contactMap.dispose();
      environment.dispose();
      renderer.dispose();
    },
  };
}
