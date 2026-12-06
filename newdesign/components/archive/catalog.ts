export type CaptureAsset = { path: string; alt: string };

export type CatalogItem = {
  routeId: string;
  name: string;
  group: string;
  definition: string;
  assets: { bad: CaptureAsset; good: CaptureAsset };
};

export type CatalogFolder = { slug: string; name: string; description: string };
