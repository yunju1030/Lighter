export type FigmaSource = {
  fileKey: string; nodeId: string; url: string; frameName: string; fileName: string;
  version?: string; topLevel?: boolean;
};
export type FigmaFrame = { id: string; name: string; path: string; topLevel: boolean };
