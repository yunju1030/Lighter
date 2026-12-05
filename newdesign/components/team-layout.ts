"use client";

import { useSyncExternalStore } from "react";
import type { TeamLayout } from "../lib/team-layout";

type Positions = TeamLayout["positions"];
const emptyView: { positions: Positions; error: string } = { positions: {}, error: "" };
const readEmpty = () => emptyView;
const subscribeEmpty = () => () => {};

export function createTeamLayoutChannel(endpoint: string) {
  let saved: TeamLayout = { revision: "-1", positions: {} };
  let view = emptyView;
  let queued: Positions = {};
  let sending: Positions | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let nextSend = 0;
  let retries = 0;
  let error = "";
  const listeners = new Set<() => void>();

  function notify() {
    view = { positions: { ...saved.positions, ...sending, ...queued }, error };
    listeners.forEach((listener) => listener());
  }

  function accept(layout: TeamLayout) {
    if (BigInt(layout.revision) <= BigInt(saved.revision)) return false;
    saved = layout;
    return true;
  }

  function schedule(delay: number) {
    if (timer === undefined && !sending && Object.keys(queued).length) timer = setTimeout(send, Math.max(0, delay));
  }

  async function send() {
    clearTimeout(timer);
    timer = undefined;
    if (sending || !Object.keys(queued).length) return;
    const patch = queued;
    sending = patch;
    queued = {};
    // Only one write is in flight per tab; newer points replace queued intermediate ones.
    nextSend = performance.now() + 100;
    let retryable = true;
    try {
      const body = JSON.stringify({ positions: patch });
      const response = await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" },
        body, keepalive: body.length < 32_000, signal: AbortSignal.timeout(8000) });
      retryable = response.status >= 500 || response.status === 429;
      if (!response.ok) throw new Error();
      const layout: TeamLayout = await response.json();
      if (sending !== patch) return;
      accept(layout);
      error = "";
      retries = 0;
    } catch {
      if (sending !== patch) return;
      error = "팀에 창 위치를 저장하지 못했습니다.";
      if (retryable && listeners.size) {
        queued = { ...patch, ...queued };
        nextSend = performance.now() + Math.min(5000, 400 * 2 ** Math.min(retries++, 4));
      }
    } finally {
      if (sending === patch) {
        sending = null;
        notify();
        schedule(nextSend - performance.now());
      }
    }
  }

  return {
    read: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    receive(event: MessageEvent<string>) {
      if (accept(JSON.parse(event.data) as TeamLayout)) notify();
    },
    publish(positions: Positions, finished = false) {
      Object.assign(queued, positions);
      if (finished) {
        notify();
        void send();
      } else schedule(nextSend - performance.now());
    },
    clear() {
      clearTimeout(timer);
      timer = undefined;
      sending = null;
      queued = {};
      saved = { revision: "-1", positions: {} };
      error = "";
      retries = 0;
      notify();
    },
  };
}

export function useTeamFrameLayout(channel?: ReturnType<typeof createTeamLayoutChannel>) {
  return useSyncExternalStore(channel?.subscribe ?? subscribeEmpty, channel?.read ?? readEmpty, readEmpty);
}
