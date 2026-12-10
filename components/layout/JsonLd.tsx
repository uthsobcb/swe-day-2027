import { event } from "@/config/event";

/** Event schema only once date + venue are confirmed (Google requires both). FAQ schema always. */
export function JsonLd({ faqs }: { faqs: { q: string; a: string }[] }) {
  const data: object[] = [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
  if (event.date && event.venue) {
    data.push({
      "@context": "https://schema.org",
      "@type": "Event",
      name: event.name,
      startDate: event.date,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: { "@type": "Place", name: event.venue.name, address: event.venue.address },
      organizer: { "@type": "Organization", name: `${event.organizer.department}, ${event.organizer.university}` },
      image: [`${event.siteUrl}/opengraph-image`],
      description: event.taglines.primary,
    });
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
