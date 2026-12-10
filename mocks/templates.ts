import type { RubricCriterion, SubmissionField } from "@/types/platform";

/**
 * Starting form schemas + rubrics. ILLUSTRATIVE ONLY: final requirements and judging
 * criteria are not confirmed. Admins edit these in the form builder / rubric editor.
 */
const f = (id: string, type: SubmissionField["type"], label: string, extra: Partial<SubmissionField> = {}): SubmissionField => ({
  id,
  type,
  label,
  required: false,
  ...extra,
});

export const formTemplates: Record<string, SubmissionField[]> = {
  "ai-hackathon": [
    f("h-intro", "instructions", "Submission requirements are illustrative", { description: "Final hackathon requirements will be confirmed by the organizing committee. Fields may change." }),
    f("h-basics", "heading", "The project"),
    f("project_name", "short_text", "Project name", { required: true, placeholder: "e.g. FloodSense" }),
    f("tagline", "short_text", "Project tagline", { required: true, placeholder: "One line that sells it" }),
    f("theme", "select", "Problem statement / theme", { required: true, options: ["Theme to be announced", "Open innovation"] }),
    f("description", "long_text", "Project description", { required: true }),
    f("problem", "long_text", "Problem being addressed", { required: true }),
    f("solution", "long_text", "Proposed solution", { required: true }),
    f("h-tech", "heading", "Under the hood"),
    f("technologies", "checkboxes", "Technologies used", { options: ["Python", "TypeScript", "Next.js", "FastAPI", "Flutter", "PyTorch", "TensorFlow", "Other"] }),
    f("ai_models", "long_text", "AI models or techniques used", { placeholder: "Models, datasets, prompting or training approaches" }),
    f("h-links", "heading", "Links & files"),
    f("repo", "repo_url", "GitHub repository URL", { required: true, placeholder: "https://github.com/..." }),
    f("demo_url", "url", "Live demonstration URL"),
    f("video", "video_url", "Demonstration video URL"),
    f("deck", "file", "Presentation file", { accept: [".pdf", ".pptx"], maxSizeMB: 20 }),
    f("docs", "file", "Project documentation", { accept: [".pdf", ".md"], maxSizeMB: 10 }),
    f("screens", "files", "Screenshots", { accept: ["image/*"], maxSizeMB: 5 }),
    f("notes", "long_text", "Additional notes"),
    f("ack", "acknowledgement", "Our team confirms this work was created for SWE-DAY 2027 and follows the competition rules.", { required: true }),
  ],
  "research-poster": [
    f("r-intro", "instructions", "Poster requirements are illustrative", { description: "Final format, size and deadlines will be published by the organizers." }),
    f("project_name", "short_text", "Research title", { required: true }),
    f("abstract", "long_text", "Abstract", { required: true, description: "Up to ~250 words" }),
    f("area", "select", "Research area", { required: true, options: ["Software Engineering", "AI & Machine Learning", "Cybersecurity", "HCI", "Data Science", "Other"] }),
    f("authors", "short_text", "Author names", { required: true, placeholder: "Comma separated" }),
    f("affiliation", "short_text", "Affiliation", { placeholder: "Department, University" }),
    f("supervisor", "short_text", "Supervisor"),
    f("keywords", "short_text", "Keywords", { placeholder: "Comma separated" }),
    f("poster", "file", "Poster file", { required: true, accept: [".pdf", "image/*"], maxSizeMB: 25 }),
    f("paper", "file", "Supporting research document", { accept: [".pdf"], maxSizeMB: 20 }),
    f("pref", "radio", "Presentation preference", { options: ["Morning slot", "Afternoon slot", "No preference"] }),
    f("notes", "long_text", "Additional notes"),
    f("ack", "acknowledgement", "I confirm all listed authors agreed to this submission.", { required: true }),
  ],
  "project-showcase": [
    f("project_name", "short_text", "Project title", { required: true }),
    f("category", "select", "Project category", { required: true, options: ["Web", "Mobile", "AI/ML", "IoT / Hardware", "Game", "Other"] }),
    f("overview", "long_text", "Project overview", { required: true }),
    f("problem", "long_text", "Problem statement"),
    f("objectives", "long_text", "Project objectives"),
    f("technologies", "short_text", "Technologies used"),
    f("demo_url", "url", "Demonstration URL"),
    f("repo", "repo_url", "GitHub URL"),
    f("screens", "files", "Screenshots", { accept: ["image/*"], maxSizeMB: 5 }),
    f("docs", "file", "Project documentation", { accept: [".pdf"], maxSizeMB: 10 }),
    f("h-ex", "heading", "Exhibition needs"),
    f("ex-note", "instructions", "Requests are not guaranteed", { description: "Organizers will confirm which exhibition resources can be provided." }),
    f("needs", "checkboxes", "Exhibition requirements", { options: ["Electricity", "Table space", "Internet access", "Monitor / display", "Extra hardware space"] }),
    f("equipment", "long_text", "Equipment you will bring"),
  ],
  "bug-hunting": [
    f("b-scope", "instructions", "Only test authorized competition assets", { description: "Testing anything outside the published scope is prohibited. Scope will be published before the competition." }),
    f("project_name", "short_text", "Finding title", { required: true }),
    f("asset", "select", "Affected authorized challenge or asset", { required: true, options: ["Scope to be announced"] }),
    f("category", "select", "Category", { required: true, options: ["Logic error", "Input validation", "Authentication", "Access control", "Information disclosure", "Performance", "Other"] }),
    f("description", "long_text", "Description & reproduction steps", { required: true }),
    f("evidence", "files", "Evidence attachments", { accept: ["image/*", ".txt", ".pdf"], maxSizeMB: 10 }),
    f("impact", "long_text", "Impact", { required: true }),
    f("fix", "long_text", "Remediation recommendation"),
  ],
  "cultural-performance": [
    f("type", "select", "Performance type", { required: true, options: ["Song", "Dance", "Drama", "Recitation", "Instrumental", "Other"] }),
    f("performer", "short_text", "Performer or group name", { required: true }),
    f("project_name", "short_text", "Performance title", { required: true }),
    f("people", "long_text", "Participant details", { placeholder: "Names and student IDs of everyone performing" }),
    f("duration", "number", "Estimated duration (minutes)", { required: true }),
    f("equipment", "long_text", "Equipment requirements"),
    f("media", "url", "Supporting media (link)", { placeholder: "Rehearsal video, track, etc." }),
  ],
};

const c = (id: string, name: string, description: string, maxScore: number, weight: number): RubricCriterion => ({
  id,
  name,
  description,
  maxScore,
  weight,
  instructions: "",
  levels: [],
  requireFeedback: false,
});

/** Example rubrics. Criteria and weights are illustrative and fully configurable. */
export const rubricTemplates: Record<string, RubricCriterion[]> = {
  "ai-hackathon": [
    c("innovation", "Innovation", "Originality of the idea and approach.", 10, 25),
    c("technical", "Technical implementation", "Quality, completeness and use of AI.", 10, 25),
    c("problem", "Problem-solving", "How well the solution addresses the problem.", 10, 20),
    c("impact", "Practical impact", "Real-world usefulness and feasibility.", 10, 15),
    c("presentation", "Presentation", "Clarity of demo and pitch.", 10, 15),
  ],
  "research-poster": [
    c("clarity", "Clarity", "Is the research question and method clear?", 10, 30),
    c("rigor", "Rigor", "Soundness of methodology and evidence.", 10, 30),
    c("contribution", "Contribution", "Novelty and significance.", 10, 25),
    c("design", "Poster design", "Visual communication.", 10, 15),
  ],
  "project-showcase": [
    c("innovation", "Innovation", "Originality.", 10, 30),
    c("execution", "Execution", "Working, polished product.", 10, 40),
    c("demo", "Demo", "Exhibition and explanation.", 10, 30),
  ],
  "bug-hunting": [
    c("severity", "Severity", "Impact of the finding.", 10, 50),
    c("quality", "Report quality", "Reproducibility and clarity.", 10, 30),
    c("fix", "Remediation", "Usefulness of the recommendation.", 10, 20),
  ],
};
