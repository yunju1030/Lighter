import "server-only";
import type { InspectionResponse } from "../inspection";

export function getInspectionStatus(): InspectionResponse {
  return {
    status: "not-connected",
    sections: {
      observations: [],
      candidateTypes: [],
      references: [],
    },
  };
}
