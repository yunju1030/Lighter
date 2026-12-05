"use client";

import { useRef } from "react";
import { useEntryRobots } from "../../../components/entry/entry-shell";
import styles from "./library-shell.module.css";

export function LibraryRobot() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEntryRobots(root, canvas);

  return <div ref={root} className={styles.robot} aria-hidden="true">
    <div data-entry-robot="blue" />
    <canvas ref={canvas} />
  </div>;
}
