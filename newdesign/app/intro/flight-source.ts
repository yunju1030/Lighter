import type { Object3D, Quaternion } from "three";

/** Frame data from the live landing camera, in viewport CSS pixels and robot-local units. */
export type FlightSource = {
  x: number;
  y: number;
  size: number;
  depth: number;
  offsetX: number;
  offsetY: number;
  orientation: Quaternion;
  model: Object3D;
  transfer: () => HTMLCanvasElement;
  restore: () => void;
};

export const flightWindow = 2.7;
let readSource: (() => FlightSource | undefined) | undefined;

export function registerFlightSource(read: () => FlightSource | undefined) {
  readSource = read;
  return () => { if (readSource === read) readSource = undefined; };
}

export function landingRobotFrame() {
  return readSource?.();
}

export type FlightDestination = "/" | "/about" | "/library" | "/projects" | "/start";

export function requestRobotFlight(href: FlightDestination) {
  return !window.dispatchEvent(new CustomEvent<FlightDestination>("lighter:archive-flight", {
    cancelable: true, detail: href,
  }));
}
