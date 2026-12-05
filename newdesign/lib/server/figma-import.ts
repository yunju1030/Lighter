import "server-only";
import { basename, dirname } from "node:path";
import { BlobReader, BlobWriter, TextReader, ZipWriter } from "@zip.js/zip.js";
import { Problem } from "../../../server/project-access";
import { frameContext, getFrame, normalizeNode, parseFigmaLink, renderFrame } from "../../../server/figma-api";
import { analyzeImage, imageModel, imageRules, prepareImage } from "../../../server/image-analysis";
import { imageAnalysisConfigured } from "../../../server/openrouter-image";
import { ruleFor } from "../../../app/inspection-rules";
import { figmaReviewFile, type FigmaReview } from "../figma-review";

function html(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

export async function importFigma(token: string, data: Record<string, unknown>) {
  const link = parseFigmaLink(data.link);
  const node = typeof data.node === "string" ? normalizeNode(data.node) : undefined;
  if (!node) throw new Problem("분석할 Figma 프레임을 선택해 주세요.");
  const version = typeof data.version === "string" && /^[\w-]{1,128}$/.test(data.version) ? data.version : undefined;
  const current = await getFrame(token, link.fileKey, node, version);
  if (version && current.version !== version) throw new Problem("프레임 버전이 변경됐어요. 목록을 다시 불러와 주세요.", 409);
  const png = await renderFrame(token, link.fileKey, node, current.version);
  const url = new URL(link.url);
  url.searchParams.set("node-id", node.replace(":", "-"));
  const review: FigmaReview = { url: url.toString(), name: current.frame.name.slice(0, 160), status: "unavailable", findings: [] };
  if (imageAnalysisConfigured()) {
    try {
      const base = basename(process.cwd()) === "newdesign" ? dirname(process.cwd()) : process.cwd();
      const rules = await imageRules(base);
      const context = frameContext(current.frame);
      const nodes: { id: string; links?: { to: string }[] }[] = JSON.parse(context);
      rules.figmaNodes = new Map(nodes.map(({ id, links }) => [id, new Set(links?.map(({ to }) => to))]));
      rules.prompt += "\nFigma 프레임 구조와 프로토타입 근거: " + context;
      const prepared = await prepareImage(new File([png], "figma-frame.png", { type: "image/png" }));
      const result = await analyzeImage(prepared.image, imageModel(), rules);
      review.findings = result.findings.map((finding) => ({
        typeId: finding.typeId, severity: finding.severity,
        title: ruleFor(finding.typeId)?.title ?? finding.observation, evidence: finding.evidence,
        reason: finding.reason, verification: finding.verification, improvement: finding.improvement, x: finding.x, y: finding.y,
      }));
      review.status = "complete";
    } catch {
      // The frame can still be shared and reviewed manually if the analysis service is unavailable.
    }
  }
  const zip = new ZipWriter(new BlobWriter("application/zip"));
  await zip.add("index.html", new TextReader(`<!doctype html><meta charset="utf-8"><title>${html(review.name)}</title><main><img src="figma-frame.png" alt="${html(review.name)}" style="display:block;width:100%;height:auto"></main>`));
  await zip.add("figma-frame.png", new BlobReader(png), { level: 0 });
  await zip.add(figmaReviewFile, new TextReader(JSON.stringify(review)));
  return new Response(await zip.close(), { headers: { "Content-Type": "application/zip", "Cache-Control": "private, no-store",
    "Content-Disposition": "attachment; filename=figma-review.zip", "X-Lighter-Frame": encodeURIComponent(review.name) } });
}
