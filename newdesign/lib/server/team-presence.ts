import "server-only";
import type { CursorPoint, TeamCursor } from "../team-presence";

type Peer = {
  id: string;
  name: string;
  session: string;
  send: (cursors: TeamCursor[]) => void;
  point: CursorPoint | null;
  sequence: number;
  lastMove: number;
  expiry?: ReturnType<typeof setTimeout>;
  rollover?: ReturnType<typeof setTimeout>;
};

const projects = new Map<string, Map<string, Peer>>();

function broadcast(peers: Map<string, Peer>) {
  const cursors = [...peers.values()].flatMap(({ id, name, point }) => point ? [{ id, name, point }] : []);
  for (const peer of peers.values()) peer.send(cursors.filter(({ id }) => id !== peer.id));
}

// Cursor presence lives only in the process serving the team's SSE connections.
export function connectCursor(team: string, id: string, session: string, name: string, send: Peer["send"]) {
  const peers = projects.get(team) ?? new Map<string, Peer>();
  const previous = peers.get(id);
  if (previous && previous.session !== session) return null;
  if (peers.size >= 100 && !previous) return null;
  projects.set(team, peers);
  if (previous) {
    clearTimeout(previous.expiry);
    clearTimeout(previous.rollover);
  }
  const peer: Peer = { id, session, name, send, point: previous?.point ?? null,
    sequence: previous?.sequence ?? -1, lastMove: previous?.lastMove ?? 0 };
  peers.set(id, peer);
  refreshExpiry(peers, peer);
  send([...peers.values()].flatMap((other) => other !== peer && other.point
    ? [{ id: other.id, name: other.name, point: other.point }] : []));
  return (rotating = false) => {
    if (peers.get(id) !== peer) return;
    function remove() {
      if (peers.get(id) !== peer) return;
      clearTimeout(peer.expiry);
      peers.delete(id);
      if (!peers.size) projects.delete(team);
      else if (peer.point) broadcast(peers);
    }
    if (rotating) {
      // The existing SSE route reconnects periodically. Keep presence through a short rollover.
      peer.send = () => {};
      peer.rollover = setTimeout(remove, 2200);
    } else {
      clearTimeout(peer.rollover);
      remove();
    }
  };
}

function refreshExpiry(peers: Map<string, Peer>, peer: Peer) {
  clearTimeout(peer.expiry);
  if (!peer.point) return;
  peer.expiry = setTimeout(() => {
    peer.point = null;
    broadcast(peers);
  }, 5500);
}

export function moveCursor(team: string, id: string, session: string, sequence: number, point: CursorPoint | null) {
  const peers = projects.get(team);
  const peer = peers?.get(id);
  if (!peers || !peer || peer.session !== session) return false;
  if (sequence <= peer.sequence) return true;
  peer.sequence = sequence;
  const now = Date.now();
  if (point && now - peer.lastMove < 75) return true;
  peer.lastMove = now;
  const changed = JSON.stringify(peer.point) !== JSON.stringify(point);
  peer.point = point;
  refreshExpiry(peers, peer);
  if (changed) broadcast(peers);
  return true;
}
