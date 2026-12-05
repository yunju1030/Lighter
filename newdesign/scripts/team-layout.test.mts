import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { createTeamLayoutChannel } from "../components/team-layout.ts";
import type { TeamLayout } from "../lib/team-layout.ts";

test("drag updates coalesce, and a late acknowledgement cannot undo a teammate's newer layout", { timeout: 3000 }, async (t) => {
  const channel = createTeamLayoutChannel("/api/teams/test/layout");
  const finalSent = Promise.withResolvers<void>();
  const requests: { patch: TeamLayout["positions"]; reply: (layout: TeamLayout) => void }[] = [];
  t.mock.method(globalThis, "fetch", (_url: string, init: RequestInit) => new Promise<Response>((resolve) => {
    requests.push({ patch: JSON.parse(String(init.body)).positions, reply: (layout) => resolve(Response.json(layout)) });
    if (requests.length === 2) finalSent.resolve();
  }));
  const first = { "screen:1": { x: 10, y: 10 } };
  const latest = { "screen:1": { x: 80, y: -5 } };
  const other = { "screen:2": { x: 50, y: 100 } };

  channel.publish(first, true);
  channel.publish({ "screen:1": { x: 35, y: 8 } });
  channel.publish(latest, true);
  assert.equal(requests.length, 1);
  channel.receive(new MessageEvent("layout", { data: JSON.stringify({ revision: "2", positions: { ...first, ...other } }) }));
  assert.deepEqual(channel.read().positions, { ...latest, ...other });
  requests[0].reply({ revision: "1", positions: first });
  await finalSent.promise;
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1].patch, latest);
  assert.deepEqual(channel.read().positions, { ...latest, ...other });
  requests[1].reply({ revision: "3", positions: { ...latest, ...other } });
  await setImmediate();
  assert.deepEqual(channel.read(), { positions: { ...latest, ...other }, error: "" });
});
