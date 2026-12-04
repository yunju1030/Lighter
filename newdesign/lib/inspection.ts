export type InspectionResponse = {
  status: "not-connected";
  sections: {
    observations: readonly [];
    candidateTypes: readonly [];
    references: readonly [];
  };
};
