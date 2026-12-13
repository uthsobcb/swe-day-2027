/**
 * Deterministic FICTIONAL demo database. No real student data.
 * Same seed → same records on server and client.
 */
import type {
  Announcement, AppNotification, AuditLog, Certificate, CheckIn, DemoDB, Evaluation, JudgeAssignment, Participant, ParticipantCategory,
  Payment, PaymentStatus, Registration, RegistrationStatus, ResultSet, SegmentAdmin, SegmentRegistration, Submission, SubmissionStatus,
  Team, TeamMember, Ticket, TicketStatus, User,
} from "@/types/platform";
import { segments } from "@/config/segments";
import { schedule } from "@/config/schedule";
import { defaultStaffRoles } from "@/config/roles";
import { defaultWorkflow } from "@/config/workflows";
import { SAMPLE_FEE_BDT, samplePaymentMethods, SEED_NOW } from "@/config/demo";
import { formTemplates, rubricTemplates } from "./templates";

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Tahsin", "Nadia", "Rafid", "Ishrat", "Sami", "Tanjila", "Arnob", "Mehjabin", "Fahim", "Sadia", "Nafis", "Raisa", "Zarif", "Labiba", "Ayman", "Nusrat", "Tasnim", "Mahir", "Sumaiya", "Rakib", "Anika", "Shafin", "Tahmid", "Farzana", "Imran", "Lamia", "Rifat", "Jannatul", "Ashik", "Prova", "Sakib", "Maisha", "Tanvir", "Orpa", "Zubayer", "Riya", "Ehsan", "Nabila", "Siam", "Sharmin"];
const LAST = ["Ahmed", "Rahman", "Hossain", "Islam", "Chowdhury", "Karim", "Sarker", "Haque", "Akter", "Uddin", "Mahmud", "Kabir", "Siddique", "Talukder", "Biswas", "Das", "Roy", "Paul", "Saha", "Mollah", "Sultana", "Bhuiyan", "Mia", "Alam"];
const DEPTS: [string, number][] = [["Software Engineering", 82], ["Computer Science & Engineering", 8], ["Multimedia & Creative Technology", 4], ["Information Technology & Management", 3], ["Electrical & Electronic Engineering", 3]];
const BATCHES = ["Batch 58", "Batch 59", "Batch 60", "Batch 61", "Batch 62", "Batch 63", "Batch 64", "Batch 65"];
const TEAM_NAMES = ["Null Pointers", "Byte Me", "Stack Smashers", "The Overfitters", "Async Avengers", "Merge Conflict", "Root Access", "Segfault Society", "Gradient Descenders", "Lambda Lions", "Kernel Panic", "404 Found", "Code Rangers", "Tensor Tigers", "Dhaka Devs", "Bit Brigade", "Recursive Rebels", "Heap Heroes", "Pixel Pirates", "Quantum Quokkas", "Cache Me Outside", "Sudo Squad", "Infinite Loop", "Binary Bandits", "Floating Points", "Commit Crew", "Hash Hunters", "Deadlock Dodgers"];

const pad = (n: number, w = 4) => String(n).padStart(w, "0");
const PEOPLE = 240;
const BASE = new Date(SEED_NOW).getTime();
const daysAgo = (d: number, rnd = 0) => new Date(BASE - d * 86400000 - rnd * 3600000).toISOString();
const eventTime = (hhmm: string) => `2027-01-27T${hhmm}:00+06:00`;

export function createSeed(): DemoDB {
  const r = mulberry32(20270128);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const weighted = <T,>(a: [T, number][]) => {
    let x = r() * a.reduce((s, [, w]) => s + w, 0);
    for (const [v, w] of a) if ((x -= w) < 0) return v;
    return a[0][0];
  };

  /* ── Staff users ── */
  const users: User[] = [
    { id: "u-coord-1", name: "Dr. Shirin Akter", email: "coordinator@demo.swe-day.test", role: "coordinator", staffRoleId: "role-coordinator", segmentScopes: ["ai-hackathon", "capture-the-flag"] },
    { id: "u-coord-2", name: "Mahbub Alam", email: "coordinator2@demo.swe-day.test", role: "coordinator", staffRoleId: "role-coordinator", segmentScopes: ["research-poster", "project-showcase"] },
    { id: "u-judge-1", name: "Arif Hossain", email: "judge@demo.swe-day.test", role: "judge", staffRoleId: "role-judge", segmentScopes: ["ai-hackathon", "research-poster"], organization: "Industry (demo)" },
    { id: "u-judge-2", name: "Dr. Rumana Kabir", email: "judge2@demo.swe-day.test", role: "judge", staffRoleId: "role-judge", segmentScopes: ["ai-hackathon", "project-showcase"], organization: "Academia (demo)" },
    { id: "u-judge-3", name: "Tareq Mahmud", email: "judge3@demo.swe-day.test", role: "judge", staffRoleId: "role-judge", segmentScopes: ["ai-hackathon", "bug-hunting"], organization: "Alumni (demo)" },
    { id: "u-judge-4", name: "Dr. Selina Haque", email: "judge4@demo.swe-day.test", role: "judge", staffRoleId: "role-judge", segmentScopes: ["research-poster", "project-showcase"], organization: "Academia (demo)" },
    { id: "u-vol-1", name: "Sabbir Khan", email: "volunteer@demo.swe-day.test", role: "volunteer", staffRoleId: "role-checkin", segmentScopes: [] },
    { id: "u-vol-2", name: "Mim Sultana", email: "volunteer2@demo.swe-day.test", role: "volunteer", staffRoleId: "role-resources", segmentScopes: [] },
    { id: "u-admin-1", name: "Maliha Chowdhury", email: "admin@demo.swe-day.test", role: "admin", staffRoleId: "role-admin", segmentScopes: [] },
    { id: "u-super-1", name: "Rafiul Karim", email: "superadmin@demo.swe-day.test", role: "super_admin", staffRoleId: "role-super", segmentScopes: [] },
  ];

  /* ── Participants, registrations, payments, tickets ── */
  const participants: Participant[] = [];
  const registrations: Registration[] = [];
  const payments: Payment[] = [];
  const tickets: Ticket[] = [];
  const usedNames = new Set<string>();

  for (let i = 1; i <= PEOPLE; i++) {
    let fullName = i === 1 ? "Tahsin Ahmed" : i === 2 ? "Nadia Rahman" : "";
    while (!fullName || usedNames.has(fullName)) fullName = `${pick(FIRST)} ${pick(LAST)}`;
    usedNames.add(fullName);
    const id = `p-${pad(i)}`;
    const category: ParticipantCategory = i <= 2 ? "Student" : weighted([["Student", 88], ["Faculty", 6], ["Alumni", 4], ["Guest", 2]]);
    const created = daysAgo(Math.floor(r() * 20) + (i <= 2 ? 15 : 0), Math.floor(r() * 12));
    const persona = i <= 4;
    const regStatus: RegistrationStatus = persona ? "approved" : weighted([["approved", 62], ["pending", 24], ["correction_requested", 6], ["rejected", 4], ["cancelled", 4]]);
    const payStatus: PaymentStatus =
      persona ? "verified"
      : regStatus === "rejected" ? "rejected"
      : regStatus === "cancelled" ? "refunded"
      : category === "Faculty" ? "waived"
      : regStatus === "approved" ? weighted([["verified", 88], ["pending", 10], ["waived", 2]])
      : weighted([["pending", 70], ["failed", 15], ["verified", 15]]);
    const email = `${fullName.toLowerCase().replace(/[^a-z]+/g, ".")}${i}@demo.swe-day.test`;

    users.push({ id: `u-${id}`, name: fullName, email, role: i === 2 ? "team_leader" : "participant", participantId: id, segmentScopes: [] });
    participants.push({
      id,
      userId: `u-${id}`,
      ref: `SWE27-R-${pad(i)}`,
      fullName,
      studentId: category === "Student" ? `DEMO-${pick(["221", "222", "231", "232", "241"])}-35-${pad(i, 3)}` : `DEMO-STAFF-${pad(i, 3)}`,
      email,
      phone: `+880 1000-${pad(i, 6)}`,
      department: i <= 4 ? "Software Engineering" : weighted(DEPTS),
      university: "Daffodil International University",
      batch: category === "Student" ? pick(BATCHES) : "—",
      category,
      tshirt: pick(["S", "M", "M", "L", "L", "XL", "XXL", ""] as const),
      dietary: r() < 0.08 ? pick(["Vegetarian", "No beef", "Nut allergy"]) : "",
      accessibility: r() < 0.03 ? "Step-free access to venues" : "",
      emailVerified: regStatus !== "pending" || r() < 0.6,
      accountStatus: regStatus === "cancelled" ? "suspended" : "active",
      createdAt: created,
      notes: [],
    });
    registrations.push({
      id: `reg-${pad(i)}`,
      participantId: id,
      ref: `SWE27-R-${pad(i)}`,
      createdAt: created,
      status: regStatus,
      history: [
        { at: created, by: "system", to: "pending" },
        ...(regStatus !== "pending" ? [{ at: daysAgo(Math.floor(r() * 5)), by: "Maliha Chowdhury", from: "pending", to: regStatus, reason: regStatus === "correction_requested" ? "Student ID does not match records (demo)" : undefined }] : []),
      ],
    });
    payments.push({
      id: `pay-${pad(i)}`,
      ref: `SWE27-PAY-${pad(i)}`,
      registrationId: `reg-${pad(i)}`,
      participantId: id,
      method: payStatus === "waived" ? "Waived" : pick(samplePaymentMethods),
      expected: payStatus === "waived" ? 0 : SAMPLE_FEE_BDT,
      received: payStatus === "verified" || payStatus === "refunded" ? SAMPLE_FEE_BDT : payStatus === "pending" && r() < 0.5 ? SAMPLE_FEE_BDT : 0,
      transactionRef: payStatus === "waived" ? "—" : `DEMO-TXN-${Math.floor(r() * 1e8).toString(36).toUpperCase()}`,
      evidence: payStatus === "pending" && r() < 0.6 ? "payment-screenshot-demo.png" : undefined,
      status: payStatus,
      history: [{ at: created, by: "system", to: "pending" }, ...(payStatus !== "pending" ? [{ at: daysAgo(Math.floor(r() * 4)), by: "Finance (demo)", from: "pending", to: payStatus }] : [])],
    });
    const tStatus: TicketStatus =
      regStatus === "cancelled" || regStatus === "rejected" ? "cancelled"
      : regStatus !== "approved" ? (regStatus === "pending" ? "registration_pending" : "verification_pending")
      : payStatus === "verified" || payStatus === "waived" ? "valid"
      : "payment_pending";
    tickets.push({
      id: `tkt-${pad(i)}`,
      participantId: id,
      passNo: `SWE27-P-${pad(i)}`,
      credential: `DEMO-${Math.floor(r() * 36 ** 8).toString(36).toUpperCase().padStart(8, "0")}`,
      status: tStatus,
      issuedAt: tStatus === "valid" ? daysAgo(Math.floor(r() * 3)) : null,
      version: 1,
      revokedCredentials: [],
      history: [{ at: created, by: "system", to: tStatus }],
    });
  }
  // persona 3 (Ishrat-ish) stays a plain participant; persona 5 shows a suspended ticket
  tickets[4].status = "suspended";
  tickets[4].history.push({ at: daysAgo(1), by: "Maliha Chowdhury", from: "valid", to: "suspended", reason: "Duplicate registration under review (demo)" });

  /* ── Segment admin settings ── */
  const segmentAdmin: SegmentAdmin[] = segments.map((s) => ({
    slug: s.slug,
    published: true,
    archived: false,
    registration: "open",
    submissions: ["ai-hackathon", "research-poster", "project-showcase", "bug-hunting", "cultural-performance"].includes(s.slug) ? "open" : "not_open",
    capacity: null,
    registrationDeadline: null,
    submissionDeadline: ["ai-hackathon", "research-poster", "project-showcase"].includes(s.slug) ? "2027-01-27T15:30:00+06:00" : null,
    coordinatorIds: users.filter((u) => u.role === "coordinator" && u.segmentScopes.includes(s.slug)).map((u) => u.id),
    judgeIds: users.filter((u) => u.role === "judge" && u.segmentScopes.includes(s.slug)).map((u) => u.id),
    venueIds: [...new Set(schedule.filter((e) => e.segments?.includes(s.slug)).flatMap((e) => e.venues))],
    workflow: defaultWorkflow[s.slug].workflow,
    teamBased: defaultWorkflow[s.slug].teamBased,
    teamMax: null,
    externalUrl: s.slug === "capture-the-flag" ? null : null,
  }));

  /* ── Segment registrations ── */
  const segmentRegistrations: SegmentRegistration[] = [];
  const addSeg = (pid: string, slug: string, status: SegmentRegistration["status"] = "registered", ack = false) =>
    segmentRegistrations.push({ id: `sr-${segmentRegistrations.length + 1}`, participantId: pid, segmentSlug: slug, status, at: daysAgo(Math.floor(r() * 14)), rulesAcknowledged: ack });
  const popularity: [string, number][] = [["ai-hackathon", 22], ["capture-the-flag", 12], ["bug-hunting", 8], ["project-showcase", 12], ["research-poster", 10], ["alumni-connect", 8], ["workshops", 14], ["guest-talks", 10], ["futsal", 14], ["outdoor-sports", 9], ["cultural-performance", 7], ["live-band", 18]];
  addSeg("p-0001", "ai-hackathon", "approved", true);
  addSeg("p-0001", "research-poster", "registered");
  addSeg("p-0001", "futsal", "approved", true);
  addSeg("p-0001", "live-band", "interested");
  addSeg("p-0002", "ai-hackathon", "approved", true);
  addSeg("p-0002", "capture-the-flag", "pending_approval");
  addSeg("p-0002", "workshops", "registered");
  addSeg("p-0003", "ai-hackathon", "registered");
  addSeg("p-0004", "ai-hackathon", "approved", true);
  for (const p of participants.slice(4)) {
    const n = 1 + Math.floor(r() * 3);
    const chosen = new Set<string>();
    while (chosen.size < n) chosen.add(weighted(popularity));
    const reg = registrations.find((x) => x.participantId === p.id)!;
    for (const slug of chosen)
      addSeg(p.id, slug, reg.status === "approved" ? weighted([["approved", 55], ["registered", 40], ["interested", 5]]) : reg.status === "cancelled" ? "withdrawn" : "pending_approval", r() < 0.5);
  }

  /* ── Teams ── */
  const teams: Team[] = [];
  const teamMembers: TeamMember[] = [];
  let tn = 0;
  const makeTeam = (slug: string, memberIds: string[], name: string, status: Team["status"]) => {
    tn++;
    const id = `team-${pad(tn, 3)}`;
    teams.push({
      id,
      ref: `SWE27-T-${pad(tn, 3)}`,
      name,
      segmentSlug: slug,
      description: "",
      leaderId: memberIds[0],
      code: `JOIN-${Math.floor(r() * 36 ** 6).toString(36).toUpperCase().padStart(6, "0")}`,
      status,
      createdAt: daysAgo(Math.floor(r() * 10)),
      history: [{ at: daysAgo(10), by: "system", to: "forming" }],
    });
    memberIds.forEach((pid, k) => teamMembers.push({ teamId: id, participantId: pid, role: k === 0 ? "leader" : "member", joinedAt: daysAgo(Math.floor(r() * 9)) }));
    return id;
  };
  const npTeam = makeTeam("ai-hackathon", ["p-0002", "p-0001", "p-0004"], "Null Pointers", "forming");
  const pool = (slug: string, exclude: string[]) =>
    segmentRegistrations.filter((s) => s.segmentSlug === slug && !exclude.includes(s.participantId) && s.status !== "withdrawn").map((s) => s.participantId);
  const names = [...TEAM_NAMES.slice(1)];
  for (const [slug, size] of [["ai-hackathon", 3], ["capture-the-flag", 3], ["project-showcase", 3], ["futsal", 5], ["outdoor-sports", 4]] as const) {
    const ids = pool(slug, ["p-0001", "p-0002", "p-0003", "p-0004"]);
    for (let k = 0; k + size <= ids.length; k += size) {
      const nm = slug === "futsal" || slug === "outdoor-sports" ? `${pick(["FC", "Team", "United"])} ${pick(LAST)} ${tn}` : names.shift() ?? `Team ${tn}`;
      makeTeam(slug, ids.slice(k, k + size), nm, weighted([["complete", 50], ["approved", 30], ["forming", 15], ["correction_requested", 5]]));
    }
  }
  // persona 1's futsal team
  const futsalTeam = teams.find((t) => t.segmentSlug === "futsal")!;
  teamMembers.push({ teamId: futsalTeam.id, participantId: "p-0001", role: "member", joinedAt: daysAgo(3) });

  const invitations = [{ id: "inv-1", teamId: npTeam, participantId: "p-0003", invitedBy: "p-0002", status: "pending" as const, at: daysAgo(1) }];

  /* ── Forms & rubrics ── */
  const forms = Object.entries(formTemplates).map(([slug, fields], k) => ({
    id: `form-${k + 1}`,
    segmentSlug: slug,
    version: 1,
    status: "published" as const,
    fields,
    updatedAt: daysAgo(12),
    publishedVersions: [{ version: 1, publishedAt: daysAgo(12), fields }],
  }));
  const rubrics = Object.entries(rubricTemplates).map(([slug, criteria], k) => ({
    id: `rubric-${k + 1}`,
    segmentSlug: slug,
    version: 1,
    status: "published" as const,
    criteria,
    updatedAt: daysAgo(12),
  }));

  /* ── Submissions ── */
  const submissions: Submission[] = [];
  let sn = 0;
  const projectWords = ["Sense", "Mate", "Lens", "Flow", "Guard", "Pulse", "Hub", "Bot", "Track", "Scope"];
  const projectRoots = ["Flood", "Krishi", "Campus", "Traffic", "Health", "Bus", "Waste", "Tutor", "Air", "Market", "Legal", "Blood"];
  const addSubmission = (slug: string, owner: { teamId?: string; participantId?: string }, status: SubmissionStatus, title: string) => {
    sn++;
    const created = daysAgo(Math.floor(r() * 8) + 1);
    const answers: Submission["answers"] = { project_name: title };
    const done = !["not_started", "draft"].includes(status);
    if (slug === "ai-hackathon") Object.assign(answers, { tagline: `${title}: AI for everyday Bangladesh (demo)`, theme: "Open innovation", description: "Fictional demo project description.", problem: "A fictional problem statement for the demo.", solution: "A fictional AI-powered solution.", technologies: ["Python", "Next.js", "PyTorch"], repo: done ? `https://github.com/demo/${title.toLowerCase()}` : "", demo_url: done ? `https://${title.toLowerCase()}.demo.test` : "" });
    if (slug === "research-poster") Object.assign(answers, { abstract: "Fictional abstract used for demonstration purposes only.", area: pick(["Software Engineering", "AI & Machine Learning", "Cybersecurity", "HCI"]), authors: "Demo Author", keywords: "demo, research", poster: done ? [{ id: `att-${sn}`, name: "poster.pdf", size: 3_400_000, type: "application/pdf" }] : null });
    if (slug === "project-showcase") Object.assign(answers, { category: pick(["Web", "Mobile", "AI/ML", "IoT / Hardware"]), overview: "Fictional exhibition project.", needs: ["Electricity", "Table space"] });
    submissions.push({
      id: `sub-${pad(sn, 3)}`,
      ref: `SWE27-S-${pad(sn, 3)}`,
      segmentSlug: slug,
      formVersion: 1,
      ownerType: owner.teamId ? "team" : "individual",
      ...owner,
      title,
      answers,
      status,
      createdAt: created,
      updatedAt: daysAgo(Math.floor(r() * 2), Math.floor(r() * 20)),
      submittedAt: done ? daysAgo(1, Math.floor(r() * 20)) : undefined,
      versions: [{ version: 1, kind: done ? "submitted" : "draft", savedAt: created, by: owner.participantId ?? owner.teamId!, answers }],
      history: [{ at: created, by: "participant", to: "draft" }, ...(done ? [{ at: daysAgo(1), by: "participant", from: "draft", to: "submitted" }] : [])],
      internalNotes: [],
    });
    return `sub-${pad(sn, 3)}`;
  };
  addSubmission("ai-hackathon", { teamId: npTeam }, "draft", "FloodSense");
  addSubmission("research-poster", { participantId: "p-0001" }, "draft", "Measuring Code Review Fatigue in Student Teams");
  for (const t of teams.filter((t) => t.segmentSlug === "ai-hackathon" && t.id !== npTeam))
    addSubmission("ai-hackathon", { teamId: t.id }, weighted([["submitted", 45], ["under_review", 25], ["draft", 20], ["changes_requested", 5], ["resubmitted", 5]]), `${pick(projectRoots)}${pick(projectWords)}`);
  for (const t of teams.filter((t) => t.segmentSlug === "project-showcase"))
    addSubmission("project-showcase", { teamId: t.id }, weighted([["submitted", 50], ["accepted", 20], ["draft", 25], ["rejected", 5]]), `${pick(projectRoots)} ${pick(projectWords)}`);
  for (const s of segmentRegistrations.filter((s) => s.segmentSlug === "research-poster" && s.participantId !== "p-0001").slice(0, 26))
    addSubmission("research-poster", { participantId: s.participantId }, weighted([["submitted", 50], ["under_review", 25], ["draft", 20], ["changes_requested", 5]]), `${pick(["A Study of", "Towards", "Evaluating", "An Empirical Look at"])} ${pick(["Flaky Tests", "LLM Code Assistants", "Bangla NLP", "Mobile Accessibility", "Agile in Startups", "Phishing Awareness"])}`);
  for (const s of segmentRegistrations.filter((s) => s.segmentSlug === "bug-hunting").slice(0, 10))
    addSubmission("bug-hunting", { participantId: s.participantId }, weighted([["submitted", 60], ["draft", 40]]), `${pick(["Unvalidated", "Missing", "Broken", "Leaky"])} ${pick(["input on login", "rate limit", "access check", "error message"])} (demo)`);
  for (const s of segmentRegistrations.filter((s) => s.segmentSlug === "cultural-performance").slice(0, 12))
    addSubmission("cultural-performance", { participantId: s.participantId }, weighted([["submitted", 50], ["accepted", 30], ["draft", 20]]), `${pick(["Song", "Dance", "Drama"])}: ${pick(["Ekla Cholo", "Spring Rain", "City Lights", "Code & Rhythm"])} (demo)`);

  /* ── Judges, assignments, evaluations ── */
  const judges = users.filter((u) => u.role === "judge").map((u) => ({ userId: u.id, name: u.name, organization: u.organization ?? "", segmentSlugs: u.segmentScopes }));
  const assignments: JudgeAssignment[] = [];
  const evaluations: Evaluation[] = [];
  for (const s of submissions.filter((s) => ["submitted", "under_review", "resubmitted", "accepted"].includes(s.status) && rubricTemplates[s.segmentSlug])) {
    const eligible = judges.filter((j) => j.segmentSlugs.includes(s.segmentSlug));
    const chosen = eligible.slice(0, 2);
    // Hackathon is seeded fully judged so the publish-results demo (scenario E) can complete;
    // other segments keep unassigned / pending work for the judge portal.
    const complete = s.segmentSlug === "ai-hackathon";
    if (!complete && s.status === "submitted" && r() < 0.3) continue; // some still unassigned
    for (const j of chosen) {
      assignments.push({ id: `asg-${assignments.length + 1}`, judgeId: j.userId, submissionId: s.id, assignedAt: daysAgo(1) });
      const crit = rubricTemplates[s.segmentSlug];
      const st = complete ? "submitted" : s.status === "under_review" ? weighted([["submitted", 70], ["draft", 20], ["none", 10]]) : s.status === "accepted" ? "submitted" : weighted([["submitted", 25], ["draft", 15], ["none", 60]]);
      if (st === "none" || (!complete && j.userId === "u-judge-1" && r() < 0.5)) continue;
      evaluations.push({
        id: `ev-${evaluations.length + 1}`,
        judgeId: j.userId,
        submissionId: s.id,
        rubricVersion: 1,
        scores: Object.fromEntries(crit.map((c) => [c.id, Math.round((4 + r() * 6) * 2) / 2])),
        feedback: Object.fromEntries(crit.map((c) => [c.id, ""])),
        overall: "Solid demo project. Fictional feedback.",
        status: st as Evaluation["status"],
        updatedAt: daysAgo(0, Math.floor(r() * 20)),
      });
    }
  }
  const resultSets: ResultSet[] = Object.keys(rubricTemplates).map((slug) => ({ segmentSlug: slug, status: "draft", aggregation: "weighted_mean", tieRule: "shared_rank", awards: {}, adjustments: [], feedbackReleased: false }));

  /* ── Rehearsal check-ins (clearly demo) ── */
  const checkIns: CheckIn[] = [];
  const validTickets = tickets.filter((t) => t.status === "valid" && !["p-0001", "p-0002"].includes(t.participantId));
  validTickets.forEach((t, k) => {
    if (r() > 0.42) return;
    const mins = 8 * 60 + Math.floor(r() * r() * 180);
    const at = eventTime(`${pad(Math.floor(mins / 60), 2)}:${pad(mins % 60, 2)}`);
    checkIns.push({ id: `ci-${checkIns.length + 1}`, ticketId: t.id, participantId: t.participantId, checkpoint: "main", at, by: k % 2 ? "Sabbir Khan" : "Mim Sultana", location: "Main gate" });
    t.status = "checked_in";
    if (r() < 0.45) checkIns.push({ id: `ci-${checkIns.length + 1}`, ticketId: t.id, participantId: t.participantId, checkpoint: "lunch", at: eventTime(`12:${pad(30 + Math.floor(r() * 29), 2)}`), by: "Mim Sultana", location: "Shadhinota Sammelon Kendro" });
    if (r() < 0.6) checkIns.push({ id: `ci-${checkIns.length + 1}`, ticketId: t.id, participantId: t.participantId, checkpoint: "tshirt", at: eventTime(`${pad(9 + Math.floor(r() * 3), 2)}:${pad(Math.floor(r() * 59), 2)}`), by: "Mim Sultana", location: "Registration desk" });
  });

  /* ── Announcements & notifications ── */
  const announcements: Announcement[] = [
    { id: "ann-1", title: "Welcome to SWE-DAY 2027 — 27 January", message: "SWE-DAY 2027 takes place on Wednesday, 27 January 2027. Keep your e-ticket handy; it's your entry pass on the day.", priority: "important", audience: "all", attachments: [], status: "published", pinned: true, publishAt: daysAgo(6), expiresAt: null, createdAt: daysAgo(6), authorId: "u-admin-1" },
    { id: "ann-2", title: "Hackathon rules are being finalised", message: "The AI Hackathon rulebook and judging criteria will be published here. Form your teams now.", priority: "normal", audience: "segment", segmentSlug: "ai-hackathon", attachments: [], status: "published", pinned: false, publishAt: daysAgo(3), expiresAt: null, createdAt: daysAgo(3), authorId: "u-coord-1" },
    { id: "ann-3", title: "Research poster format", message: "Poster size and printing guidelines will be announced. You can upload a draft poster now.", priority: "normal", audience: "segment", segmentSlug: "research-poster", attachments: [], status: "published", pinned: false, publishAt: daysAgo(2), expiresAt: null, createdAt: daysAgo(2), authorId: "u-coord-2" },
    { id: "ann-4", title: "Schedule is tentative", message: "The published schedule is preliminary and may change. Check the portal for updates.", priority: "normal", audience: "all", attachments: [], status: "published", pinned: false, publishAt: daysAgo(1), expiresAt: null, createdAt: daysAgo(1), authorId: "u-admin-1" },
    { id: "ann-5", title: "Judges briefing", message: "Judges briefing details will be shared with assigned judges.", priority: "normal", audience: "judges", attachments: [], status: "published", pinned: false, publishAt: daysAgo(1), expiresAt: null, createdAt: daysAgo(1), authorId: "u-admin-1" },
    { id: "ann-6", title: "Volunteer check-in training", message: "Draft — volunteer training session details.", priority: "normal", audience: "volunteers", attachments: [], status: "draft", pinned: false, publishAt: null, expiresAt: null, createdAt: daysAgo(0), authorId: "u-admin-1" },
  ];
  const notifications: AppNotification[] = [];
  const notify = (userId: string, n: Omit<AppNotification, "id" | "userId">) => notifications.push({ id: `n-${notifications.length + 1}`, userId, ...n });
  for (const uid of ["u-p-0001", "u-p-0002"]) {
    notify(uid, { kind: "announcement", title: "Welcome to SWE-DAY 2027", body: "Your festival journey starts here. Your e-ticket is in the portal.", href: "/portal/ticket", priority: "important", read: false, at: daysAgo(6) });
    notify(uid, { kind: "segment", title: "Hackathon rules coming soon", body: "Rules and judging criteria will appear in your workspace.", href: "/portal/segments/ai-hackathon", priority: "normal", read: false, at: daysAgo(3) });
    notify(uid, { kind: "submission", title: "Hackathon draft saved", body: "Your team's FloodSense draft is saved. Submit before the deadline.", href: "/portal/submissions", priority: "normal", read: true, at: daysAgo(2) });
    notify(uid, { kind: "payment", title: "Payment verified (demo)", body: "Your demo payment has been verified.", priority: "normal", read: true, at: daysAgo(5) });
    notify(uid, { kind: "schedule", title: "Schedule is tentative", body: "Times and venues may change. We'll notify you.", href: "/portal/schedule", priority: "normal", read: false, at: daysAgo(1) });
  }
  notify("u-p-0003", { kind: "team_invite", title: "Team invitation: Null Pointers", body: "Nadia Rahman invited you to join Null Pointers (AI Hackathon).", href: "/portal/teams", priority: "important", read: false, at: daysAgo(1) });

  /* ── Certificates (eligibility only — nothing issued) ── */
  const certificates: Certificate[] = [
    { id: "cert-1", ref: "SWE27-C-0001", participantId: "p-0001", category: "participation", title: "Certificate of Participation", status: "eligible" },
    { id: "cert-2", ref: "SWE27-C-0002", participantId: "p-0001", category: "competition", segmentSlug: "ai-hackathon", title: "AI Hackathon — Competition Participation", status: "eligible" },
    { id: "cert-3", ref: "SWE27-C-0003", participantId: "p-0002", category: "participation", title: "Certificate of Participation", status: "eligible" },
  ];

  const auditLogs: AuditLog[] = [
    { id: "log-1", at: daysAgo(6), actorId: "u-admin-1", actorName: "Maliha Chowdhury", role: "admin", action: "announcement.publish", resource: "Announcement", resourceRef: "ann-1", next: "published" },
    { id: "log-2", at: daysAgo(2), actorId: "u-admin-1", actorName: "Maliha Chowdhury", role: "admin", action: "registration.approve", resource: "Registration", resourceRef: "SWE27-R-0004", prev: "pending", next: "approved" },
    { id: "log-3", at: daysAgo(1), actorId: "u-admin-1", actorName: "Maliha Chowdhury", role: "admin", action: "ticket.suspend", resource: "Ticket", resourceRef: "SWE27-P-0005", prev: "valid", next: "suspended", reason: "Duplicate registration under review (demo)" },
  ];

  return {
    users,
    staffRoles: defaultStaffRoles,
    participants,
    registrations,
    payments,
    tickets,
    checkIns,
    segmentAdmin,
    customSegments: [],
    segmentRegistrations,
    teams,
    teamMembers,
    invitations,
    forms,
    submissions,
    judges,
    assignments,
    rubrics,
    evaluations,
    resultSets,
    schedule: schedule.map((e) => ({ ...e, published: true })),
    scheduleStatus: "published",
    announcements,
    notifications,
    certificates,
    auditLogs,
    favorites: { "u-p-0001": ["opening", "talks"] },
    counters: { participant: PEOPLE, team: tn, submission: sn, audit: auditLogs.length, notification: notifications.length },
    // Organizers add real numbers in the admin Payments page; the demo starts with none.
    paymentAccounts: [],
  };
}
