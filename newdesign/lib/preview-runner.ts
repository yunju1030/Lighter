// Serialized into the opaque preview document. Only the narrow wrappers below
// cross from the interpreter to the browser DOM.
type Pseudo = object | string | number | boolean | null | undefined | void;
type Interpreter = {
  REGEXP_MODE: number;
  appendCode(source: string): void;
  step(): boolean;
  nativeToPseudo(value: object): object;
  setProperty(target: object, key: string, value: Pseudo): void;
  createNativeFunction(fn: (...args: Pseudo[]) => Pseudo): object;
};

export function runPreview(scripts: string[], channel: string, elementSelector: string) {
  const send = (type: string, path?: string) => parent.postMessage({ channel, type, path }, "*");
  let selecting = false;
  let comparison: { node: Text; original: string; preview: string } | null = null;
  let hovered: HTMLElement | null = null;
  const routeSelector = "a[data-lighter-page], area[data-lighter-page]";
  let pointerRoute: Element | null = null;
  let lastRoute: string | undefined;
  let routePending = false;
  let picked: { node: HTMLElement; id: number } | null = null;
  let request = 0;
  let lastRect = "";
  let nextId = 2 ** 32;
  let reviewOffsets: number[] = [];
  function reportReviewOffsets() {
    if (!reviewOffsets.length) return;
    const points = reviewOffsets.flatMap((offset) => {
      const target = document.querySelector(`[data-lighter-offset="${offset}"]`);
      if (!target) return [];
      const rect = target.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) return [];
      return [{ offset, x: Math.max(0, Math.min(innerWidth - 13, rect.right)), y: Math.max(13, rect.top) }];
    });
    parent.postMessage({ channel, type: "personal-review-points", points }, "*");
  }
  document.addEventListener("scroll", reportReviewOffsets, true);
  window.addEventListener("resize", reportReviewOffsets);
  window.addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.channel !== channel || event.data?.type !== "personal-review-offsets") return;
    const offsets = event.data.offsets;
    if (!Array.isArray(offsets) || offsets.length > 200 || !offsets.every((offset) => Number.isSafeInteger(offset) && offset >= 0)) return;
    const selected = event.data.selectedOffset ?? (!reviewOffsets.length ? offsets[0] : undefined);
    reviewOffsets = offsets;
    if (offsets.includes(selected)) document.querySelector(`[data-lighter-offset="${selected}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    reportReviewOffsets();
  });
  const ids = new WeakMap<HTMLElement, number>();
  const tabStops = new Map<HTMLElement, string | null>();

  function clearPick() {
    cancelAnimationFrame(request);
    picked?.node.removeAttribute("data-lighter-picked");
    picked = null;
  }
  function highlight(node: HTMLElement | null) {
    if (hovered === node) return;
    hovered?.removeAttribute("data-lighter-hover");
    hovered = node;
    hovered?.setAttribute("data-lighter-hover", "");
  }
  function candidate(target: EventTarget | null) {
    const node = target instanceof Element ? target.closest(elementSelector) : null;
    if (!(node instanceof HTMLElement) || !node.innerText.trim()) return null;
    return node;
  }
  function linkAt(target: EventTarget | null) {
    return target instanceof Element ? target.closest(routeSelector) : null;
  }
  function reportRoute() {
    if (routePending) return;
    routePending = true;
    queueMicrotask(() => {
      routePending = false;
      const focused = document.activeElement;
      const link = (pointerRoute?.isConnected && pointerRoute) ||
        (document.hasFocus() && focused?.matches(":focus-visible") ? linkAt(focused) : null);
      // Only the URLs rewritten by the preview compiler can illuminate a route.
      const data = link && link.getAttribute("data-lighter-page");
      const path = data ? (JSON.parse(data) as { path: string }).path : undefined;
      if (path === lastRoute) return;
      lastRoute = path;
      send("route-focus", path);
    });
  }
  function bounds(node: HTMLElement) {
    if (!node.isConnected) return null;
    const rect = node.getBoundingClientRect();
    const x = Math.max(0, rect.left);
    const y = Math.max(0, rect.top);
    const width = Math.min(rect.right, document.documentElement.clientWidth) - x;
    const height = Math.min(rect.bottom, document.documentElement.clientHeight) - y;
    return width > 0 && height > 0 ? { x, y, width, height } : null;
  }
  const findingNodes = Array.from(document.querySelectorAll<HTMLElement>("[data-lighter-finding]"));
  if (findingNodes.length) {
    function reportFindings() {
      const entries = findingNodes.flatMap((node) => {
        const dialog = node.closest("dialog[open]");
        const rect = dialog && node.checkVisibility({ visibilityProperty: true }) ? bounds(node) : null;
        if (!dialog || !rect) return [];
        const actions = Array.from(dialog.querySelectorAll<HTMLElement>("button, a")).filter((action) =>
          action.closest("dialog") === dialog && action.checkVisibility({ visibilityProperty: true }) && action.innerText.trim());
        const selected = actions.indexOf(node);
        if (selected < 0 || actions.length > 12) return [];
        return [{ id: Number(node.getAttribute("data-lighter-finding")), rect, selected,
          actions: actions.map((action) => {
            const style = getComputedStyle(action);
            return { text: action.innerText.replace(/\s+/g, " ").trim().slice(0, 4000),
              color: style.color, background: style.backgroundColor, borderColor: style.borderTopColor };
          }) }];
      });
      parent.postMessage({ channel, type: "finding-layout", entries }, "*");
    }
    let pending = false;
    const schedule = () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        reportFindings();
      });
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open", "style", "class", "hidden"] });
    window.addEventListener("resize", schedule);
    document.addEventListener("scroll", schedule, true);
    void document.fonts.ready.then(schedule);
    schedule();
  }
  function track() {
    if (!picked) return;
    const rect = bounds(picked.node);
    const key = JSON.stringify(rect);
    if (key !== lastRect) {
      lastRect = key;
      parent.postMessage({ channel, type: "element-rect", id: picked.id, rect }, "*");
    }
    request = requestAnimationFrame(track);
  }
  function pin(node: HTMLElement, id: number) {
    clearPick();
    picked = { node, id };
    node.setAttribute("data-lighter-picked", "");
    const rect = bounds(node);
    lastRect = JSON.stringify(rect);
    request = requestAnimationFrame(track);
    return rect;
  }
  function pick(node: HTMLElement, keyboard: boolean) {
    if (comparison) return;
    const text = node.innerText.replace(/\s+/g, " ").trim().slice(0, 4000);
    if (!text) return;
    const source = node.getAttribute("data-lighter-source");
    let id = source === null ? ids.get(node) : Number(source);
    if (id === undefined) {
      id = nextId++;
      ids.set(node, id);
    }
    const rect = pin(node, id);
    const context = [
      node.closest("section, article, form, main")?.querySelector("h1,h2,h3"),
      node.previousElementSibling, node.nextElementSibling,
    ].filter((item): item is HTMLElement => item instanceof HTMLElement && item !== node &&
      !item.contains(node) && !node.contains(item) && item.getClientRects().length > 0)
      .map((item) => item.innerText.replace(/\s+/g, " ").trim().slice(0, 115))
      .join(" · ");
    parent.postMessage({ channel, type: "element-pick", id, text, rect, keyboard, context,
      link: node.getAttribute("data-lighter-page"), source: source === null ? null : Number(source) }, "*");
  }
  function applyMode(enabled: boolean) {
    if (selecting === enabled) return;
    selecting = enabled;
    if (enabled) {
      document.querySelectorAll<HTMLElement>(elementSelector).forEach((node) => {
        if (!node.textContent?.trim() || node.tabIndex >= 0) return;
        tabStops.set(node, node.getAttribute("tabindex"));
        node.tabIndex = 0;
      });
    } else {
      clearPick();
      highlight(null);
      for (const [node, value] of tabStops) {
        if (value === null) node.removeAttribute("tabindex");
        else node.setAttribute("tabindex", value);
      }
      tabStops.clear();
    }
  }

  let observingComments = false;
  let commenting = false;
  let commentLayoutPending = false;
  let commentDown: { id: number; x: number; y: number } | null = null;
  function reportCommentViewport() {
    if (!observingComments || commentLayoutPending) return;
    commentLayoutPending = true;
    requestAnimationFrame(() => {
      commentLayoutPending = false;
      parent.postMessage({ channel, type: "comment-viewport",
        viewport: { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight } }, "*");
    });
  }
  let cursorTimer: number | undefined;
  let cursorInViewport: { x: number; y: number } | undefined;
  function reportCursor() {
    if (!cursorInViewport || cursorTimer !== undefined) return;
    cursorTimer = window.setTimeout(() => {
      cursorTimer = undefined;
      if (cursorInViewport) parent.postMessage({ channel, type: "team-cursor-point",
        point: { x: cursorInViewport.x + scrollX, y: cursorInViewport.y + scrollY } }, "*");
    }, 30);
  }
  document.addEventListener("pointermove", (event) => {
    if (!observingComments || !event.isTrusted || !event.isPrimary || event.pointerType === "touch") return;
    cursorInViewport = { x: event.clientX, y: event.clientY };
    reportCursor();
  }, true);
  document.addEventListener("pointerout", (event) => {
    if (observingComments && event.isTrusted && event.isPrimary && event.relatedTarget === null) {
      clearTimeout(cursorTimer);
      cursorTimer = undefined;
      cursorInViewport = undefined;
      send("team-cursor-leave");
    }
  }, true);
  window.addEventListener("scroll", () => { reportCommentViewport(); reportCursor(); });
  window.addEventListener("resize", reportCommentViewport);
  document.addEventListener("pointerdown", (event) => {
    if (!observingComments) return;
    if (!commenting) { send("comment-outside"); return; }
    if (!event.isPrimary || event.button !== 0) return;
    commentDown = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.stopImmediatePropagation();
  }, true);
  document.addEventListener("pointerup", (event) => {
    const down = commentDown;
    if (!commenting || !down || down.id !== event.pointerId) return;
    commentDown = null;
    event.stopImmediatePropagation();
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) return;
    parent.postMessage({ channel, type: "comment-point",
      point: { x: event.clientX + scrollX, y: event.clientY + scrollY } }, "*");
  }, true);
  document.addEventListener("pointercancel", () => { commentDown = null; }, true);
  document.addEventListener("click", (event) => {
    if (!commenting) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  document.addEventListener("keydown", (event) => {
    if (observingComments && event.key === "Escape") send("comment-escape");
  }, true);
  const style = document.createElement("style");
  style.textContent = "[data-lighter-hover]{outline:2px solid #687683!important;outline-offset:2px!important;cursor:crosshair!important}[data-lighter-picked]{outline:2px solid #364f65!important;outline-offset:2px!important}[data-lighter-commenting], [data-lighter-commenting] *{cursor:crosshair!important}";
  document.head.appendChild(style);
  document.addEventListener("pointerover", (event) => {
    if (selecting) highlight(candidate(event.target));
    if (event.pointerType !== "touch") {
      pointerRoute = linkAt(event.target);
      reportRoute();
    }
  });
  document.addEventListener("pointerout", (event) => {
    if (selecting) highlight(candidate(event.relatedTarget));
    if (event.pointerType !== "touch") {
      pointerRoute = linkAt(event.relatedTarget);
      reportRoute();
    }
  });
  document.addEventListener("pointerdown", () => { if (!selecting) send("select"); });
  document.addEventListener("focusin", (event) => {
    if (selecting) highlight(candidate(event.target));
    else send("select");
    reportRoute();
  });
  document.addEventListener("focusout", (event) => {
    if (selecting) highlight(candidate(event.relatedTarget));
    reportRoute();
  });
  window.addEventListener("blur", reportRoute);
  document.addEventListener("keydown", (event) => {
    if (!selecting) return;
    if (event.key === "Escape") { send("element-dismiss"); return; }
    if (event.key !== "Enter" && event.key !== " ") return;
    const node = candidate(event.target);
    if (!node) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) pick(node, true);
  }, true);
  document.addEventListener("click", (event) => {
    if (!selecting) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const node = candidate(event.target);
    if (node) pick(node, event.detail === 0);
    else { send("select"); send("element-dismiss"); }
  }, true);
  document.addEventListener("auxclick", (event) => {
    if (selecting) event.preventDefault();
  }, true);
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const submitter = event.target.closest("button, input");
    // Sandboxed forms cannot submit. Close native dialog forms without enabling submission.
    if ((submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement) &&
        submitter.type === "submit" && submitter.form &&
        (submitter.getAttribute("formmethod") ?? submitter.form.method).toLowerCase() === "dialog") {
      event.preventDefault();
      submitter.form.closest("dialog")?.close(submitter.value);
      return;
    }
    const anchor = event.target.closest("a, area");
    if (!anchor) return;
    const path = anchor.getAttribute("data-lighter-page");
    if (path) {
      event.preventDefault();
      send("page", path);
    } else if (anchor.hasAttribute("data-lighter-blocked")) {
      event.preventDefault();
      send("limited");
    }
  });
  document.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!(event.target instanceof HTMLFormElement) || event.target.method !== "dialog") send("limited");
    else event.target.closest("dialog")?.close();
  });
  window.addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.channel !== channel) return;
    const { type, requestId, id, original, preview } = event.data;
    if (type === "comments-observe" && typeof event.data.enabled === "boolean") {
      observingComments = true;
      commenting = event.data.enabled;
      commentDown = null;
      document.documentElement.toggleAttribute("data-lighter-commenting", commenting);
      const restore = event.data.restore;
      if (restore && Number.isFinite(restore.x) && Number.isFinite(restore.y) &&
          restore.x >= 0 && restore.y >= 0 && restore.x <= 1_000_000 && restore.y <= 1_000_000) {
        window.scrollTo({ left: restore.x, top: restore.y, behavior: "instant" });
      }
      reportCommentViewport();
    }
    if (type === "comments-reveal" && observingComments) {
      const { x, y } = event.data;
      if (Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x <= 1_000_000 && y <= 1_000_000) {
        window.scrollTo({ left: Math.max(0, x - innerWidth / 2), top: Math.max(0, y - innerHeight / 2), behavior: "instant" });
        reportCommentViewport();
      }
    }
    if (type === "copy-preview" && typeof requestId === "string") {
      if (comparison && comparison.node.data === comparison.preview) comparison.node.data = comparison.original;
      comparison = null;
      if (id === null) return;
      const node = picked && picked.id === id ? picked.node : null;
      const text = node?.firstChild;
      const accepted = selecting && node?.getAttribute("data-lighter-source") === String(id) &&
        typeof original === "string" && typeof preview === "string" && text instanceof Text &&
        node.childNodes.length === 1 && text.data === original && !!bounds(node);
      if (accepted) {
        comparison = { node: text, original, preview };
        text.data = preview;
      }
      parent.postMessage({ channel, type: "copy-preview-result", requestId, accepted }, "*");
    }
    if (type === "selection-mode" && typeof event.data.enabled === "boolean" &&
        (id === null || (Number.isSafeInteger(id) && id >= 0))) {
      applyMode(event.data.enabled);
      if (picked && picked.id !== id) clearPick();
      if (selecting && !picked && typeof id === "number" && id < 2 ** 32) {
        const node = document.querySelector(`[data-lighter-source="${id}"]`);
        if (node instanceof HTMLElement) {
          const rect = pin(node, id);
          parent.postMessage({ channel, type: "element-rect", id, rect }, "*");
        }
      }
    }
    if (event.data.type === "element-focus" && picked?.id === event.data.id) {
      picked?.node.focus({ preventScroll: true });
    }
    if (event.data.type === "hash" && typeof event.data.hash === "string") {
      document.getElementById(event.data.hash)?.scrollIntoView();
    }
    if (type === "restore-dialog" && Number.isSafeInteger(id) && id >= 0) {
      const dialog = document.querySelector(`dialog[data-lighter-dialog="${id}"]`);
      if (!(dialog instanceof HTMLDialogElement) || !dialog.isConnected) return;
      if (!dialog.open) dialog.showModal();
      const elementId = event.data.elementId;
      if (!Number.isSafeInteger(elementId) || elementId < 0) return;
      const target = dialog.querySelector(`[data-lighter-source="${elementId}"]`);
      if (!(target instanceof HTMLElement)) return;
      requestAnimationFrame(() => {
        if (!bounds(target)) target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        const ring = "0 0 0 3px rgb(41 115 88 / 48%)";
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          const previous = target.style.boxShadow;
          target.style.boxShadow = ring;
          window.setTimeout(() => { if (target.style.boxShadow === ring) target.style.boxShadow = previous; }, 500);
        } else {
          const existing = getComputedStyle(target).boxShadow;
          target.animate([{ boxShadow: ring, offset: 0 }, { boxShadow: ring, offset: 0.38 }, { boxShadow: existing }],
            { duration: 550, easing: "ease-out" });
        }
      });
    }
  });
  if (!scripts.length) return;

  const Engine = (globalThis as unknown as {
    JSInterpreter?: new (source: string, init: (vm: Interpreter, global: object) => void) => Interpreter;
    Interpreter?: new (source: string, init: (vm: Interpreter, global: object) => void) => Interpreter;
  });
  const Constructor = Engine.JSInterpreter ?? Engine.Interpreter;
  let callbacks = 0;
  try {
    if (!Constructor) throw new Error();
    const interpreter = new Constructor(scripts.join("\n;\n"), (vm, global) => {
      const make = (methods: Record<string, (...args: Pseudo[]) => Pseudo>) => {
        const value = vm.nativeToPseudo({});
        for (const [name, fn] of Object.entries(methods)) vm.setProperty(value, name, vm.createNativeFunction(fn));
        return value;
      };
      const register = (target: EventTarget, type: Pseudo, callback: Pseudo) => {
        if ((type !== "click" && type !== "change" && type !== "input" && type !== "DOMContentLoaded") ||
            !callback || typeof callback !== "object" || callbacks >= 200) return;
        const name = "__lighterHandler" + callbacks++;
        vm.setProperty(global, name, callback);
        const invoke = () => {
          try {
            vm.appendCode(name + "();");
            execute(vm);
          } catch {
            send("limited");
          }
        };
        if (type === "DOMContentLoaded") queueMicrotask(invoke);
        else target.addEventListener(type, invoke);
      };
      const element = (node: Element | null) => node ? make({
        addEventListener: (type, callback) => register(node, type, callback),
        showModal: () => { if (node instanceof HTMLDialogElement && !node.open) node.showModal(); },
        close: () => { if (node instanceof HTMLDialogElement) node.close(); },
      }) : null;
      vm.setProperty(global, "document", make({
        querySelector: (selector) => typeof selector === "string" ? element(document.querySelector(selector)) : null,
        getElementById: (id) => typeof id === "string" ? element(document.getElementById(id)) : null,
        addEventListener: (type, callback) => register(document, type, callback),
      }));
    });
    interpreter.REGEXP_MODE = 0;
    execute(interpreter);
  } catch {
    send("limited");
  }

  function execute(vm: Interpreter) {
    for (let budget = 0; budget < 20_000; budget++) if (!vm.step()) return;
    throw new Error("Preview script execution limit");
  }
}
