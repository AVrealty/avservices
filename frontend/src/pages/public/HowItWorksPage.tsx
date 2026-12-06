import { steps } from "@/content/site";
import { Icon } from "@/components/common/Icon";
import { ServiceBanner } from "@/components/public/ServiceBanner";
import { ServiceJourneyPhone } from "@/components/public/ServiceJourneyPhone";
import { PageHeading } from "@/components/public/PageHeading";
import { Container } from "@/components/common/Container";
import { SectionLabel } from "@/components/common/SectionLabel";
import { TextLink } from "@/components/common/TextLink";

const faqs = [
  [
    "How do I get started?",
    "Call or email the office to discuss your service needs and confirm availability. The team can help you understand the next step.",
  ],
  [
    "Will I review an estimate before repairs begin?",
    "Yes. After inspection, staff prepare the recommended work and estimate for your review. Repairs proceed after your approval. Changes to approved estimates return for review.",
  ],
  [
    "Who purchases replacement parts?",
    "You purchase required replacement parts independently, based on the inspection findings. After you confirm the parts are ready, staff coordinate the repair appointment.",
  ],
  [
    "How is completed work checked?",
    "The technician documents the work in a completion report. Staff review that report and verify completion before closing the request.",
  ],
  [
    "How do I confirm service coverage?",
    "Contact the office with your city or ZIP code and the service you need. The team will confirm coverage and availability for your property.",
  ],
];

export default function HowItWorksPage() {
  return (
    <>
      <PageHeading
        title="A clear plan. From start to finish."
        description="Know what happens next, what you approve, and who takes care of the details. Here’s how the AV Services process fits together."
      />
      <section className="py-16 lg:py-24">
        <Container className="grid gap-10 lg:grid-cols-[.8fr_1.4fr] lg:gap-24">
          <aside className="min-w-0 self-start">
            <ServiceJourneyPhone />
          </aside>
          <div className="divide-y divide-line">
            {steps.map((step, index) => (
              <article key={step.title} className="flex gap-5 py-8 first:pt-0 lg:gap-7">
                <span className="grid size-10 shrink-0 place-items-center bg-rose-50 font-mono text-sm text-brand">
                  0{index + 1}
                </span>
                <div>
                  <h2 className="text-2xl leading-tight">{step.title}</h2>
                  <p className="mt-4 text-base">{step.description}</p>
                  <p className="mt-3 text-base text-slate-500">{step.detail}</p>
                </div>
              </article>
            ))}
          </div>
        </Container>
      </section>
      <section className="bg-paper py-16 lg:py-20">
        <Container className="grid gap-10 lg:grid-cols-[.8fr_1.4fr] lg:gap-24">
          <div>
            <SectionLabel>GOOD TO KNOW</SectionLabel>
            <h2 className="mt-5 text-4xl leading-tight">
              A few questions,
              <br />
              answered.
            </h2>
            <p className="mt-5 text-base">Have something else in mind?</p>
            <TextLink href="/contact" className="mt-4">
              Get in touch
              <Icon name="arrow" className="size-5" />
            </TextLink>
          </div>
          <div className="divide-y divide-slate-300 border-y border-slate-300">
            {faqs.map(([question, answer]) => (
              <details key={question} className="group">
                <summary className="flex list-none items-center justify-between gap-5 py-6 text-base font-medium [&::-webkit-details-marker]:hidden">
                  {question}
                  <span className="text-2xl font-normal text-brand" aria-hidden="true">
                    <span className="group-open:hidden">+</span>
                    <span className="hidden group-open:inline">−</span>
                  </span>
                </summary>
                <p className="pr-8 pb-6 text-base">{answer}</p>
              </details>
            ))}
          </div>
        </Container>
      </section>
      <ServiceBanner />
    </>
  );
}
