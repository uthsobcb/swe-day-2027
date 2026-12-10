import type { WorkflowKind, WorkspaceTab } from "@/types/platform";

/** Configuration-driven segment workspaces: tabs + participant journey per workflow kind. */
export const workflows: Record<WorkflowKind, { label: string; tabs: WorkspaceTab[]; steps: string[]; submissionNoun: string }> = {
  project: {
    label: "Team project",
    tabs: ["overview", "rules", "team", "submission", "announcements", "schedule", "results"],
    steps: ["Registration completed", "Team formed", "Rules acknowledged", "Project submitted", "Evaluation completed", "Results announced"],
    submissionNoun: "project",
  },
  research: {
    label: "Research poster",
    tabs: ["overview", "rules", "submission", "announcements", "schedule", "results"],
    steps: ["Registration completed", "Rules acknowledged", "Poster submitted", "Review completed", "Presented on the day", "Results announced"],
    submissionNoun: "poster",
  },
  showcase: {
    label: "Project exhibition",
    tabs: ["overview", "rules", "team", "submission", "announcements", "schedule", "results"],
    steps: ["Registration completed", "Team formed", "Rules acknowledged", "Project submitted", "Exhibition approved", "Results announced"],
    submissionNoun: "exhibit",
  },
  "security-ctf": {
    label: "Capture the Flag",
    tabs: ["overview", "rules", "team", "announcements", "schedule", "results"],
    steps: ["Registration completed", "Team formed", "Rules of engagement acknowledged", "Competition played", "Results announced"],
    submissionNoun: "flag",
  },
  "security-bug": {
    label: "Bug hunting",
    tabs: ["overview", "rules", "submission", "announcements", "schedule", "results"],
    steps: ["Registration completed", "Scope & rules acknowledged", "Findings submitted", "Findings triaged", "Results announced"],
    submissionNoun: "finding",
  },
  sports: {
    label: "Sports tournament",
    tabs: ["overview", "rules", "team", "announcements", "schedule", "results"],
    steps: ["Registration completed", "Team roster submitted", "Team approved", "Matches played", "Results announced"],
    submissionNoun: "roster",
  },
  cultural: {
    label: "Performance",
    tabs: ["overview", "rules", "submission", "announcements", "schedule"],
    steps: ["Registration completed", "Performance details submitted", "Audition / approval", "Performed on stage"],
    submissionNoun: "performance",
  },
  session: {
    label: "Session",
    tabs: ["overview", "announcements", "schedule"],
    steps: ["Registration completed", "Attended"],
    submissionNoun: "",
  },
};

/** Default workflow for each public segment. Admins can change it in /admin/segments. */
export const defaultWorkflow: Record<string, { workflow: WorkflowKind; teamBased: boolean }> = {
  "ai-hackathon": { workflow: "project", teamBased: true },
  "capture-the-flag": { workflow: "security-ctf", teamBased: true },
  "bug-hunting": { workflow: "security-bug", teamBased: false },
  "project-showcase": { workflow: "showcase", teamBased: true },
  "research-poster": { workflow: "research", teamBased: false },
  "alumni-connect": { workflow: "session", teamBased: false },
  workshops: { workflow: "session", teamBased: false },
  "guest-talks": { workflow: "session", teamBased: false },
  futsal: { workflow: "sports", teamBased: true },
  "outdoor-sports": { workflow: "sports", teamBased: true },
  "cultural-performance": { workflow: "cultural", teamBased: false },
  "live-band": { workflow: "session", teamBased: false },
};
