import { PageHeading } from "@/components/public/PageHeading";
import { Icon } from "@/components/common/Icon";
import { ButtonLink } from "@/components/common/ButtonLink";
import { Container } from "@/components/common/Container";
import { SectionLabel } from "@/components/common/SectionLabel";
import { TextLink } from "@/components/common/TextLink";
import { site, serviceLocations } from "@/content/site";

export default function ContactPage() {
  return (
    <>
      <PageHeading
        title="Request a service."
        description="Tell us what needs attention. Call or email the team to discuss your repair, confirm availability, and find the next step."
      />
      <section className="py-16 lg:py-24">
        <Container className="grid items-start gap-10 lg:grid-cols-[1.05fr_1fr] lg:gap-20">
          <div>
            <ButtonLink href="/request-service" className="mb-7">
              Report an issue online
              <Icon name="arrow" className="size-5" />
            </ButtonLink>
            {[
              {
                href: site.phoneHref,
                icon: "phone",
                label: "CALL THE OFFICE",
                value: site.phone,
                text: "Let’s talk through what you need.",
              },
              {
                href: `mailto:${site.email}`,
                icon: "mail",
                label: "EMAIL THE TEAM",
                value: site.email,
                text: "Share a little detail about your project.",
              },
            ].map((method) => (
              <a
                key={method.label}
                href={method.href}
                className="group flex items-center gap-4 border-t border-line py-7"
              >
                <span className="grid size-12 shrink-0 place-items-center rounded bg-slate-100 text-navy-soft">
                  <Icon name={method.icon} className="size-6" />
                </span>
                <span className="min-w-0">
                  <small className="font-mono text-[10px] tracking-wider text-muted">
                    {method.label}
                  </small>
                  <strong className="mt-2 block text-[clamp(20px,2vw,26px)] font-medium tracking-tight break-all group-hover:text-brand">
                    {method.value}
                  </strong>
                  <span className="mt-2 block text-sm text-muted">{method.text}</span>
                </span>
                <Icon name="diagonal" className="ml-auto size-5 text-brand" />
              </a>
            ))}
            <div className="flex items-start gap-5 border-t border-line pt-6">
              <Icon name="pin" className="size-6 text-brand" />
              <div>
                <h3 className="text-lg">Local help for your home.</h3>
                <p className="mt-3 text-base">
                  Serving {serviceLocations.map((location) => location.city).join(", ")}. Share your
                  address so the team can confirm service availability and scheduling.
                </p>
              </div>
            </div>
          </div>
          <aside className="bg-paper p-7 lg:p-9">
            <SectionLabel>A LITTLE PREPARATION HELPS</SectionLabel>
            <h2 className="mt-5 text-3xl">Start with the details.</h2>
            <p className="mt-4 text-base">
              Here’s what’s useful to have in mind when you contact the office.
            </p>
            <ol className="my-6 divide-y divide-line">
              {[
                {
                  title: "What needs attention?",
                  text: "The service category and a short description of the issue.",
                },
                {
                  title: "Where is the property?",
                  text: "Your city or ZIP code, to help confirm service coverage.",
                },
                {
                  title: "What’s your timeline?",
                  text: "Let the team know your preferred timing. Appointments are confirmed by staff.",
                },
              ].map((item, index) => (
                <li key={item.title} className="flex items-start gap-5 py-5">
                  <span className="font-mono text-xs leading-loose text-brand">0{index + 1}</span>
                  <div>
                    <h3 className="text-base">{item.title}</h3>
                    <p className="mt-2 text-base">{item.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <TextLink href="/services">
              View services
              <Icon name="arrow" className="size-5" />
            </TextLink>
          </aside>
        </Container>
      </section>
      <section
        id="service-area"
        className="scroll-mt-28 pb-16 lg:pb-20"
        aria-labelledby="service-area-heading"
      >
        <Container>
          <h2 id="service-area-heading" className="text-4xl leading-tight">
            Around the corner. Ready to help.
          </h2>
          <p className="mt-5 max-w-[750px] text-lg">
            Our service locations are in San Antonio, Round Rock, and Killeen. Contact the office to
            confirm availability for your address and the work you need.
          </p>
          <div className="my-8 grid gap-5 md:grid-cols-3">
            {serviceLocations.map((location) => (
              <article key={location.city} className="rounded border border-line bg-paper p-7">
                <Icon name="pin" className="mb-5 size-6 text-brand" />
                <h3 className="text-2xl">{location.city}</h3>
                <address className="my-4 text-base leading-relaxed text-muted not-italic">
                  {location.address}
                </address>
                <TextLink href={location.href} target="_blank" rel="noreferrer">
                  Office details
                  <Icon name="diagonal" className="size-5" />
                </TextLink>
              </article>
            ))}
          </div>
          <ButtonLink href={site.phoneHref}>
            Check availability
            <Icon name="phone" className="size-5" />
          </ButtonLink>
        </Container>
      </section>
    </>
  );
}
