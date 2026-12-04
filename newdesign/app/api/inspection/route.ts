import { getInspectionStatus } from "../../../lib/server/inspection";

export function GET() {
  return Response.json(getInspectionStatus());
}
