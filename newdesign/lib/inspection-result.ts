export type InspectionCodeCitation = {
  id: string; connectionId: string; file: string; line: number; text: string;
};

export type InspectionObservation = {
  fact: string;
  code: InspectionCodeCitation[];
  rules: {
    ruleId: string; title: string; displayClass: string;
    sources: { id: string; type: string; title: string; url: string; locator: string }[];
    checked: { id: string; type: string; criterion: string }[];
    missing: string[];
    caseIds?: string[];
    verdict?: "matched" | "unconfirmed" | "excluded";
    severity?: "red" | "yellow";
    rationale?: string;
    nextCheck?: string;
    exception: "unconfirmed" | "not-assessed";
  }[];
};

export type FlowInspectionResult = {
  status: "complete" | "insufficient";
  observations: InspectionObservation[];
  missing: string[];
};
