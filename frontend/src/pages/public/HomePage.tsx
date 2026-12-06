import cabinetRepairImage from "@/assets/images/kitchen-cabinet-hinge-repair.png";
import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { HomeWorkflow } from "@/components/public/HomeWorkflow";
import { ServiceBanner } from "@/components/public/ServiceBanner";
import { ButtonLink } from "@/components/common/ButtonLink";
import { Container } from "@/components/common/Container";
import { SectionLabel } from "@/components/common/SectionLabel";
import { TextLink } from "@/components/common/TextLink";
import { services, serviceLocations } from "@/content/site";

const featuredServices = [
  { service: services[0], summary: "Leaks, fixtures, drains, and water-heater repairs." },
  { service: services[1], summary: "Outlets, lighting, panels, and everyday safety fixes." },
  { service: services[2], summary: "AC and furnace repairs, replacements, and tune-ups." },
  { service: services[4], summary: "Doors, drywall, mounting, and your household repair list." },
  { service: services[8], summary: "Roof repairs, leak fixes, and gutter cleaning." },
  { service: services[9], summary: "Diagnosis and repair for major household appliances." },
];

export default function HomePage() {
  return (
    <>
      <section className="py-9 lg:py-12">
        <Container className="grid items-center gap-8 lg:grid-cols-[.95fr_1.05fr] lg:gap-12">
          <div>
            <SectionLabel>HOME REPAIR & MAINTENANCE</SectionLabel>
            <h1 className="mt-5 text-[clamp(36px,5vw,62px)] leading-[1.1] tracking-[-.045em]">
              Home repairs.
              <br />
              <span className="text-brand">Handled with care.</span>
            </h1>
            <p className="mt-6 max-w-[500px] text-lg leading-relaxed">
              AV Services provides home repair and maintenance to help you care for the home you
              live in. From everyday fixes to ongoing upkeep, our team helps you take care of it.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-5">
              <ButtonLink href="/request-service">
                Request a service
                <Icon name="diagonal" className="size-5" />
              </ButtonLink>
              <TextLink href="/services">
                View services
                <Icon name="arrow" className="size-5" />
              </TextLink>
            </div>
            <div className="mt-7 flex items-start gap-3">
              <Icon name="pin" className="mt-1 size-5 text-brand" />
              <div>
                <p className="text-[15px] text-navy">
                  Serving {serviceLocations.map((location) => location.city).join(", ")}.
                </p>
                <Link
                  to="/contact#service-area"
                  className="mt-1 inline-flex items-center gap-2 text-sm underline underline-offset-4 hover:text-brand"
                >
                  Check availability for your address
                  <Icon name="arrow" className="size-4" />
                </Link>
              </div>
            </div>
            <p className="mt-7 max-w-[470px] border-t border-line pt-5 text-xs">
              Home services from{" "}
              <strong className="font-medium text-navy">American Veterans Realty Group</strong>
            </p>
          </div>
          <div className="aspect-4/3 overflow-hidden rounded-md bg-paper lg:aspect-square xl:aspect-4/3">
            <img
              src={cabinetRepairImage}
              alt="A technician adjusting a kitchen cabinet hinge with a screwdriver"
              width={1448}
              height={1086}
              fetchPriority="high"
              className="size-full object-cover"
            />
          </div>
        </Container>
      </section>

      <div className="border-y border-line bg-paper">
        <Container className="flex flex-wrap items-center justify-between gap-x-7 gap-y-4 py-6">
          {[
            { icon: "check", text: "Approve your estimate first" },
            { icon: "user", text: "We coordinate your technician" },
            { icon: "shield", text: "Work reviewed before closure" },
          ].map((item) => (
            <span key={item.text} className="flex items-center gap-3 text-base font-medium">
              <Icon name={item.icon} className="size-6 text-brand" />
              {item.text}
            </span>
          ))}
        </Container>
      </div>

      <section className="py-14 lg:py-20" aria-labelledby="home-services-heading">
        <Container>
          <div className="mb-8 flex items-end justify-between gap-8">
            <div>
              <h2
                id="home-services-heading"
                className="text-[clamp(30px,3.2vw,43px)] leading-tight"
              >
                The help your home needs.
              </h2>
              <p className="mt-4 max-w-[530px] text-lg">
                Everyday repairs and bigger to-dos. Start with the service that fits.
              </p>
            </div>
            <span className="hidden shrink-0 text-sm text-muted xl:inline">
              10 services. One place to start.
            </span>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {featuredServices.map(({ service, summary }) => (
              <Link
                key={service.id}
                to={`/services#${service.id}`}
                aria-label={`View ${service.name} services`}
                className="rounded-md border border-slate-200 bg-slate-50 p-7 transition-colors hover:border-slate-400 hover:bg-white focus-visible:bg-white"
              >
                <div className="mb-6 flex items-start justify-between">
                  <span className="grid size-15 place-items-center rounded border border-slate-200 bg-white text-navy-soft">
                    <Icon name={service.icon} className="size-8" />
                  </span>
                  <Icon name="diagonal" className="size-5 text-slate-500" />
                </div>
                <h3 className="text-[23px] leading-snug">{service.name}</h3>
                <p className="mt-3 text-base leading-relaxed">{summary}</p>
              </Link>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
            <ButtonLink href="/services" variant="outline">
              View all services
              <Icon name="arrow" className="size-5" />
            </ButtonLink>
            <p className="max-w-[375px] text-[15px]">
              Including landscaping, painting, pest control, and cleaning.
            </p>
          </div>
        </Container>
      </section>

      <HomeWorkflow />

      <section className="py-16 lg:py-20" aria-labelledby="home-people-heading">
        <Container className="grid items-center gap-9 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
          <div>
            <SectionLabel>PEOPLE BEHIND THE PROCESS</SectionLabel>
            <h2
              id="home-people-heading"
              className="mt-5 text-[clamp(30px,3.2vw,43px)] leading-tight"
            >
              A helping hand.
              <br />
              At every step.
            </h2>
            <p className="mt-6 text-lg leading-relaxed">
              AV Services extends the American Veterans Realty Group story beyond the keys. Our
              staff and technicians each have a part in helping you look after your home.
            </p>
            <TextLink href="/about" className="mt-6">
              Get to know AV Services
              <Icon name="arrow" className="size-5" />
            </TextLink>
          </div>
          <div className="divide-y divide-line border-l-[3px] border-brand bg-paper px-6 py-2">
            {[
              {
                icon: "phone",
                title: "Someone to coordinate the details",
                text: "Staff review your needs, arrange the technician, and keep the next step clear.",
              },
              {
                icon: "tool",
                title: "Someone to take a closer look",
                text: "Your technician inspects the issue, recommends the work, and carries out approved repairs.",
              },
              {
                icon: "check",
                title: "Someone to check the finish",
                text: "Staff review the completion report before closing your request.",
              },
            ].map((item) => (
              <article key={item.title} className="flex items-start gap-4 py-6">
                <span className="grid size-9 shrink-0 place-items-center text-navy-soft">
                  <Icon name={item.icon} className="size-7" />
                </span>
                <div>
                  <h3 className="text-xl leading-snug">{item.title}</h3>
                  <p className="mt-3 text-base">{item.text}</p>
                </div>
              </article>
            ))}
          </div>
        </Container>
      </section>
      <ServiceBanner />
    </>
  );
}
