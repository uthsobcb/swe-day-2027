const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, intro: string, cta: { label: string; url: string } | null, outro: string) {
  const html = `<!doctype html><html><body style="margin:0;background:#fafaf5;font-family:Arial,Helvetica,sans-serif;color:#151515">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:2px solid #151515;border-radius:16px">
<tr><td style="padding:28px 32px 8px;font-weight:800;font-size:20px;letter-spacing:.5px">SWE-DAY 2027</td></tr>
<tr><td style="padding:8px 32px;font-size:18px;font-weight:700">${esc(title)}</td></tr>
<tr><td style="padding:8px 32px;font-size:15px;line-height:1.55">${esc(intro)}</td></tr>
${cta ? `<tr><td style="padding:16px 32px"><a href="${esc(cta.url)}" style="display:inline-block;background:#151515;color:#fafaf5;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px">${esc(cta.label)}</a></td></tr>` : ""}
<tr><td style="padding:8px 32px 28px;font-size:13px;line-height:1.5;color:#555">${esc(outro)}</td></tr>
</table>
<p style="font-size:12px;color:#777">Department of Software Engineering, Daffodil International University</p>
</td></tr></table></body></html>`;
  const text = [`SWE-DAY 2027`, title, intro, cta ? `${cta.label}: ${cta.url}` : "", outro].filter(Boolean).join("\n\n");
  return { html, text };
}

export const templates = {
  verifyEmail: (p: { name: string; url: string }) => ({
    subject: "Confirm your email for SWE-DAY 2027",
    ...layout(`Hi ${p.name}, confirm your email`, "Confirm this address to finish setting up your SWE-DAY 2027 account.", { label: "Confirm email", url: p.url }, "This link expires in 24 hours. If you did not create an account, you can ignore this email."),
  }),
  resetPassword: (p: { name: string; url: string }) => ({
    subject: "Reset your SWE-DAY 2027 password",
    ...layout(`Hi ${p.name}, reset your password`, "We received a request to reset your password.", { label: "Choose a new password", url: p.url }, "This link expires in 30 minutes and works once. If you did not ask for this, ignore this email; your password stays the same."),
  }),
  setPassword: (p: { name: string; url: string }) => ({
    subject: "Activate your SWE-DAY 2027 account",
    ...layout(`Hi ${p.name}, activate your account`, "Set a password to activate your SWE-DAY 2027 account.", { label: "Activate account", url: p.url }, "This link expires in 24 hours and works once."),
  }),
  registrationConfirmed: (p: { name: string; reference: string; url: string }) => ({
    subject: "Your SWE-DAY 2027 registration is confirmed",
    ...layout(`You're in, ${p.name}!`, `Your registration ${p.reference} is confirmed. Your e-ticket and segment workspaces are in the participant portal.`, { label: "Open the portal", url: p.url }, "Sign in to view or print your ticket. Never share your ticket QR code."),
  }),
  teamInvitation: (p: { name: string; team: string; segment: string; url: string }) => ({
    subject: `You're invited to join ${p.team} for SWE-DAY 2027`,
    ...layout(`Hi ${p.name}, you have a team invitation`, `The team ${p.team} invited you to join them for ${p.segment}.`, { label: "View the invitation", url: p.url }, "Accept or decline it in the participant portal. If you don't know this team, you can ignore this email."),
  }),
  submissionReceived: (p: { name: string; title: string; reference: string; segment: string; url: string }) => ({
    subject: `We received your ${p.segment} submission`,
    ...layout(`Thanks, ${p.name}`, `Your submission "${p.title}" (${p.reference}) for ${p.segment} was received.`, { label: "View your submission", url: p.url }, "Until organizers start reviewing it, you can change and resubmit it in the portal while submissions are open."),
  }),
  resultsPublished: (p: { name: string; segment: string; url: string }) => ({
    subject: `${p.segment} results are published`,
    ...layout(`Hi ${p.name}, results are out`, `The results for ${p.segment} at SWE-DAY 2027 are published.`, { label: "See your results", url: p.url }, "Results and any released judges' feedback are in the participant portal."),
  }),
  certificateIssued: (p: { name: string; title: string; url: string }) => ({
    subject: "Your SWE-DAY 2027 certificate is ready",
    ...layout(`Congratulations, ${p.name}`, `Your certificate "${p.title}" has been issued.`, { label: "Download your certificate", url: p.url }, "Each certificate carries a verification link that anyone can use to confirm it is genuine."),
  }),
};
export type TemplateName = keyof typeof templates;
