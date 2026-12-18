import { event } from "@/config/event";
import { fmtEventDate } from "@/lib/accent";

const contact = event.contact.email ? `Email the organizing committee at ${event.contact.email}.` : "Official contact details for the organizing committee will be published here soon.";

export const faqs: { q: string; a: string }[] = [
  { q: "What is SWE-DAY 2027?", a: `SWE-DAY 2027 is a one-day festival by the ${event.organizer.department}, ${event.organizer.university}. It brings together technical competitions, project showcases, research, career sessions, sports, cultural performances and live music.` },
  { q: "When is SWE-DAY 2027?", a: event.date ? `${fmtEventDate(event.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}. Activities start with registration at 8:00 AM (tentative schedule).` : "The date will be announced soon." },
  { q: "Who can participate?", a: "SWE-DAY is built for the Software Engineering community: students and faculty. It isn't only for programmers. There are research, career, sports and cultural segments too. Eligibility for each segment will be published on its page." },
  { q: "How do I register?", a: "Use the registration page. Fill in your details, choose to join SWE-DAY or to compete as well, then review. Online registration opens once the organizing committee announces it. Until then the form is a preview and nothing is submitted." },
  { q: "Can I participate in multiple segments?", a: "You can select several segments when registering. Many activities run in parallel across venues, so some combinations may not be possible on the day. Check the schedule." },
  { q: "Are competitions individual or team-based?", a: "Participation type and team sizes for each competition will be announced with the official rules." },
  { q: "When will the complete rules be announced?", a: "The organizing committee will publish full rules, judging criteria and eligibility on each segment's page. Follow official SWE-DAY channels for updates." },
  { q: "Where will the event take place?", a: `On the ${event.organizer.university} campus. The tentative schedule uses the New Auditorium, Shadhinota Sammelon Kendro, Aminul Islam Seminar Hall, lab rooms, the Futsal Ground and the Main Ground.` },
  { q: "When will the registration deadline be announced?", a: event.registration.deadline ? `Registration closes on ${event.registration.deadline}.` : "The registration deadline hasn't been announced yet. It will appear on this site as soon as it's confirmed." },
  { q: "How can I become a sponsor?", a: event.contact.sponsorship ? `Reach out via ${event.contact.sponsorship}.` : "Sponsorship information and a contact channel will be published in the Sponsors section soon." },
  { q: "How can I contact the organizing committee?", a: contact },
];
