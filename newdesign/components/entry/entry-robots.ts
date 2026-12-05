import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { lightRobotStudio, studioPixelRatio } from "../../lib/robot-studio";
import { buildRobotCast, glowTexture, releaseModel } from "./robot-model";
import { createUploadLight, uploadSpot } from "./upload-scan";

const { clamp, damp, smoothstep } = THREE.MathUtils;
let teamArrivalPlayed = false;

export function mountEntryRobots(root: HTMLDivElement, canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0, 0);
  const world = new THREE.Scene();
  const environment = lightRobotStudio(renderer, world);
  const camera = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 3000);
  camera.position.z = 1200;

  const glowMap = glowTexture();
  const uploadLight = createUploadLight(world);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pointer = new THREE.Vector2();
  let pointing = false;
  let fileDragAt = -Infinity;
  let frame = 0;
  let disposed = false;
  let cleanModels: (() => void) | undefined;
  let canvasLeft = 0;
  let canvasTop = 0;

  function movePointer(event: PointerEvent) {
    pointer.set(event.clientX, event.clientY);
    pointing = event.pointerType !== "touch";
  }
  function stopPointing() { pointing = false; }
  function followFileDrag(event: DragEvent) {
    if (event.dataTransfer?.types.includes("Files")) fileDragAt = performance.now();
  }
  function stopFileDrag() { fileDragAt = -Infinity; }
  root.addEventListener("pointermove", movePointer);
  root.addEventListener("pointerleave", stopPointing);
  root.addEventListener("dragover", followFileDrag);
  root.addEventListener("drop", stopFileDrag, true);
  window.addEventListener("blur", stopPointing);

  function resize() {
    const { width, height, left, top } = canvas.getBoundingClientRect();
    canvasLeft = left;
    canvasTop = top;
    renderer.setPixelRatio(studioPixelRatio());
    renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    camera.right = Math.max(1, width);
    camera.bottom = -Math.max(1, height);
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  // Compile the scan material while fetching the model, before the first file arrives.
  void renderer.compileAsync(world, camera);

  void new GLTFLoader().loadAsync("/intro/lighter.glb").then(({ scene }) => {
    const source = scene.getObjectByName("Robot");
    if (disposed || !source) {
      releaseModel(scene);
      return;
    }

    const cast = buildRobotCast(source, world, glowMap);
    const { robots } = cast;
    cleanModels = () => { cast.dispose(); releaseModel(scene); };

    let previousBlue: HTMLElement | null = null;
    let enteredAt = 0;
    let lastFrame = 0;
    let currentScan: HTMLElement | null = null;
    let sinceScan = 0;
    let playArrival = false;
    const direction = new THREE.Vector3();
    const target = new THREE.Vector3();
    const forward = new THREE.Vector3();
    const eyePosition = new THREE.Vector3();

    function render(now: number) {
      if (disposed) return;
      const elapsed = Math.max(0, (now - lastFrame) / 1000);
      const dt = Math.min(elapsed, .12);
      lastFrame = now;
      const age = now / 1000;
      const reduced = reducedMotion.matches;
      const blueSlot = root.querySelector<HTMLElement>('[data-entry-robot="blue"]');
      const mode = blueSlot?.closest<HTMLElement>("[data-entry-mode]")?.dataset.entryMode;
      if (blueSlot !== previousBlue) {
        previousBlue = blueSlot;
        enteredAt = now;
        playArrival = mode === "team" && !teamArrivalPlayed;
        if (mode === "team") teamArrivalPlayed = true;
      }

      const upload = mode === "personal" || mode === "team-upload";
      const drop = upload ? root.querySelector("[data-entry-drop]") : null;
      const scan = drop?.querySelector<HTMLElement>("[data-entry-scan]") ?? null;
      const sweep = scan && !reduced ? drop!.getBoundingClientRect() : null;
      if (scan !== currentScan) {
        currentScan = scan ?? null;
        sinceScan = 0;
      } else if (scan) {
        // A slow GPU frame should not skip the entire pass while the read is still active.
        sinceScan += Math.min(elapsed, .14);
      }
      const onList = mode === "team";
      const joinField = mode === "team-join" ?
        root.querySelector("[data-entry-join] input:focus") ?? root.querySelector("[data-entry-join] input") : null;
      const focusedCard = !upload && !onList ? root.querySelector("[data-entry-gaze-card]:hover, [data-entry-gaze-card]:focus-visible") : null;
      const focus = (drop && now - fileDragAt < 190 ? drop : joinField ?? focusedCard)?.getBoundingClientRect();
      const pointAtCursor = (upload || onList) && pointing;

      for (const [index, robot] of robots.entries()) {
        const { variant, actor, eyes, pieces, plume, gaze, look, turn } = robot;
        const slot = variant.side === 0 ? blueSlot : root.querySelector<HTMLElement>(`[data-entry-robot="${variant.name}"]`);
        const bounds = slot?.getBoundingClientRect();
        const arrival = !reduced && playArrival && variant.side !== 0;
        const sinceDrop = (now - enteredAt) / 1000 - variant.delay;
        actor.visible = Boolean(bounds?.width && (!arrival || sinceDrop > 0));
        plume.visible = false;
        if (!actor.visible || !bounds) {
          uploadLight.aim(index, [], target, 0, 0);
          continue;
        }

        const x = bounds.left + bounds.width / 2 - canvasLeft;
        const y = bounds.top + bounds.height / 2 - canvasTop;
        const size = bounds.width;
        const fall = arrival ? smoothstep(sinceDrop, 0, 1.26) : 1;
        const rebound = arrival ? smoothstep(sinceDrop, 1.24, 1.40) * (1 - smoothstep(sinceDrop, 1.40, 1.65)) : 0;
        const settle = arrival ? smoothstep(sinceDrop, 1.42, 1.67) : 1;
        const descent = (1 - fall) * (y + size * .6);
        const hover = reduced ? 0 : Math.sin(age * 2.15 + variant.phase) * size * .016 * settle;
        actor.position.set(x, -y + descent + rebound * 8 + hover, onList ? 18 - Math.abs(variant.side) * 30 - variant.side * 8 : 0);
        actor.scale.setScalar(size / 1.92);
        // Keep the landing's near-frontal camera pitch in screen space.
        const drift = Math.sin(age * 1.24 + variant.phase);
        look.set(drift * .15, Math.sin(age * .87 + variant.phase) * .10);
        const line = scan?.querySelector<HTMLElement>(`[data-entry-scan-point="${variant.name}"]`);
        const spot = line && sweep ? uploadSpot(line, sweep, sinceScan, mode === "team-upload") : null;
        if (spot || focus || pointAtCursor) {
          const aimX = (spot?.x ?? (focus ? focus.left + focus.width / 2 : pointer.x)) - canvasLeft;
          const aimY = (spot?.y ?? (focus ? focus.top + focus.height / 2 : pointer.y)) - canvasTop;
          look.set(clamp((aimX - x) / 270, -1, 1), clamp((y - aimY) / 210, -1, 1));
        }
        if (reduced || (onList && !pointAtCursor)) look.set(0, 0);
        const response = variant.side === 0 ? 15 : variant.side < 0 ? 11 : 8.5;
        gaze.x = damp(gaze.x, look.x, response, dt);
        gaze.y = damp(gaze.y, look.y, response, dt);
        turn.x = damp(turn.x, gaze.x, 4.6, dt);
        turn.y = damp(turn.y, gaze.y, 4.6, dt);
        eyes.position.set(gaze.x * .093, gaze.y * .048, 0);
        const correction = (1 - smoothstep(sinceDrop, .68, 1.15)) * fall * (1 - fall) * 4;
        let pitch = .048 - turn.y * .17 + correction * .10;
        let yaw = turn.x * .20;
        if (spot) {
          target.set(spot.x - canvasLeft, canvasTop - spot.y, Math.max(245, sweep!.width * .43));
          // Solve gaze from the moving optical center toward the exact glass contact.
          actor.updateMatrixWorld(true);
          eyePosition.copy(robot.opticalCenter).add(eyes.position);
          actor.localToWorld(eyePosition);
          direction.subVectors(target, eyePosition).normalize();
          pitch = -Math.asin(direction.y);
          yaw = Math.atan2(direction.x, direction.z);
        }
        const turnSpeed = spot ? 19 : 8;
        actor.rotation.set(damp(actor.rotation.x, pitch, turnSpeed, dt), damp(actor.rotation.y, yaw, turnSpeed, dt),
          reduced ? 0 : drift * .013 * settle + correction * variant.side * .14, "YXZ");

        const blink = (age + variant.phase) % variant.period;
        const squint = reduced ? 0 : smoothstep(blink, .1, .17) * (1 - smoothstep(blink, .17, .265));
        for (const { piece, x: baseX, depth, height: opened } of pieces) {
          piece.position.z = depth - .18 * ((baseX + eyes.position.x) ** 2 - baseX ** 2);
          piece.scale.y = opened * (1 - .91 * squint);
        }

        actor.updateMatrixWorld(true);
        const aligned = spot ? smoothstep(actor.getWorldDirection(forward).dot(direction), .965, .997) : 0;
        uploadLight.aim(index, robot.emitters, target, spot?.halfWidth ?? 0,
          (spot?.power ?? 0) * aligned, mode === "team-upload");

        const braking = arrival ? smoothstep(sinceDrop, .54, .89) * (1 - smoothstep(sinceDrop, 1.15, 1.41)) : 0;
        if (braking > 0) {
          plume.visible = true;
          plume.material.opacity = braking * .35;
          plume.position.set(x, actor.position.y - size * .49, -35);
          plume.scale.set(size * .40, size * (.28 + .26 * braking), 1);
        }
      }

      renderer.render(world, camera);
      frame = requestAnimationFrame(render);
    }

    root.dataset.entryRobotsReady = "";
    frame = requestAnimationFrame(render);
  }).catch((error) => { if (!disposed) console.warn("Lighter robot asset could not load.", error); });

  return () => {
    disposed = true;
    delete root.dataset.entryRobotsReady;
    cancelAnimationFrame(frame);
    observer.disconnect();
    root.removeEventListener("pointermove", movePointer);
    root.removeEventListener("pointerleave", stopPointing);
    root.removeEventListener("dragover", followFileDrag);
    root.removeEventListener("drop", stopFileDrag, true);
    window.removeEventListener("blur", stopPointing);
    cleanModels?.();
    uploadLight.dispose();
    glowMap.dispose();
    environment.dispose();
    renderer.clear();
    renderer.dispose();
  };
}
