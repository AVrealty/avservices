import { services } from "@/content/site";
import { Icon } from "@/components/common/Icon";
import { ServiceBanner } from "@/components/public/ServiceBanner";
import { PageHeading } from "@/components/public/PageHeading";
import { Container } from "@/components/common/Container";
import { TextLink } from "@/components/common/TextLink";

export default function ServicesPage() {
  return (
    <>
      <PageHeading
        title="For the everyday. And the overdue."
        description="Ten ways to care for your home, from a leaking fixture to the projects on your list. Find what you need, then talk to our team about the details."
      />
      <section className="py-14 lg:pb-24">
        <Container>
          <nav
            aria-label="Find a service"
            className="mb-12 grid grid-cols-2 border-t border-l border-line md:grid-cols-3 xl:grid-cols-5"
          >
            {services.map((service) => (
              <a
                key={service.id}
                href={`#${service.id}`}
                className="flex items-center gap-2 border-r border-b border-line px-3 py-5 text-sm font-medium hover:bg-paper hover:text-brand"
              >
                <Icon name={service.icon} className="size-5" />
                <span>{service.name}</span>
                <Icon name="diagonal" className="ml-auto size-3" />
              </a>
            ))}
          </nav>
          <div className="divide-y divide-line border-y border-line">
            {services.map((service, index) => (
              <article
                key={service.id}
                id={service.id}
                className="grid scroll-mt-28 items-center gap-5 py-8 md:grid-cols-[1fr_1.2fr] lg:grid-cols-[1fr_1.25fr_auto] lg:gap-8"
              >
                <div className="flex items-center gap-4">
                  <span className="hidden font-mono text-xs text-muted xl:inline">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="grid size-12 shrink-0 place-items-center rounded bg-slate-100 text-navy-soft">
                    <Icon name={service.icon} className="size-7" />
                  </span>
                  <h2 className="text-2xl leading-tight">{service.name}</h2>
                </div>
                <div>
                  <p className="text-base">{service.description}</p>
                  <ul className="mt-4 flex flex-wrap gap-2">
                    {service.examples.map((example) => (
                      <li key={example} className="bg-slate-100 px-2.5 py-1 text-xs text-muted">
                        {example}
                      </li>
                    ))}
                  </ul>
                </div>
                <TextLink
                  href="/request-service"
                  className="text-[15px] md:col-start-2 lg:col-auto"
                  aria-label={`Ask about ${service.name}`}
                >
                  Request a service
                  <Icon name="diagonal" className="size-4" />
                </TextLink>
              </article>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap items-start gap-5 bg-paper p-6 lg:p-8">
            <Icon name="pin" className="size-6 text-brand" />
            <div className="min-w-0 flex-1">
              <h3 className="text-lg">Is your home in our service area?</h3>
              <p className="mt-2 text-sm">
                Contact the team to confirm coverage and availability for your address. Emergency
                repairs do not imply 24/7 dispatch or a guaranteed response time.
              </p>
            </div>
            <TextLink href="/contact" className="shrink-0">
              Ask the team
              <Icon name="arrow" className="size-5" />
            </TextLink>
          </div>
        </Container>
      </section>
      <ServiceBanner />
    </>
  );
}
