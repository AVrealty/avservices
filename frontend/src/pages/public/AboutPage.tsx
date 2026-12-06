import homeImage from "@/assets/images/home.jpg";
import homeInteriorImage from "@/assets/images/home-interior.jpg";
import technicianImage from "@/assets/images/technician.svg";
import { PageHeading } from "@/components/public/PageHeading";
import { ServiceBanner } from "@/components/public/ServiceBanner";
import { Icon } from "@/components/common/Icon";
import { Container } from "@/components/common/Container";
import { SectionLabel } from "@/components/common/SectionLabel";
import { TextLink } from "@/components/common/TextLink";
import { AboutStory } from "@/components/public/AboutStory";

const chapters = [
  {
    label: "WHERE WE BEGAN",
    title: "Finding home was the beginning.",
    paragraphs: [
      "American Veterans Realty Group helps people buy, sell, and invest in property across Texas. It’s where our story begins: helping people take their next step toward a place to call their own.",
      "A new address marks a beginning. Our connection to home continues beyond that moment.",
    ],
    image: homeImage,
    alt: "The exterior of a home",
    caption: "01 / A place to call your own",
  },
  {
    label: "BEYOND FINDING A HOME",
    title: "The keys are just the start.",
    paragraphs: [
      "The responsibility of caring for a home continues long after the keys change hands. Repairs need attention. Maintenance needs planning. And finding the right help can take time.",
      "From the kitchen you use every morning to the little things on your repair list, looking after a home is part of everyday life.",
    ],
    image: homeInteriorImage,
    alt: "An interior living space at home",
    caption: "02 / A home to look after",
  },
  {
    label: "THE NEXT CHAPTER: AV SERVICES",
    title: "The same care. A new way to help.",
    paragraphs: [
      "With AV Services, we’re expanding into home repair and maintenance, bringing practical support to the homes and communities we serve.",
      "Our aim is simple: make it easier to request help, understand the proposed work, and stay informed until the job is complete.",
    ],
    image: technicianImage,
    alt: "Home service technician illustration",
    caption: "03 / Care that continues",
  },
];

const process = [
  {
    icon: "home",
    title: "Request",
    text: "Tell us what needs attention. Staff review your needs and coordinate an inspection.",
  },
  {
    icon: "check",
    title: "Estimate",
    text: "Understand the proposed work and review the estimate. Repairs begin with your approval.",
  },
  {
    icon: "tool",
    title: "Repair",
    text: "Once you confirm the required parts are ready, staff coordinate your repair appointment and keep the next step clear.",
  },
  {
    icon: "shield",
    title: "Review",
    text: "Your technician documents the work. Staff verify the completion report before closing the request.",
  },
];

// Replace the dummy names and profile icons when the team details are available.
const team = [
  {
    name: "Alex Morgan",
    role: "Founder",
    description:
      "Guides the vision for AV Services, connecting our real estate roots with practical home care. Focuses on building a business that supports homeowners beyond the keys.",
  },
  {
    name: "Jordan Taylor",
    role: "Co-Founder",
    description:
      "Shapes day-to-day operations and the customer experience. Focuses on coordinating the team, keeping communication clear, and supporting a consistent process from request to completion.",
  },
  {
    name: "Casey Parker",
    role: "Head of Marketing",
    description:
      "Connects AV Services with the homeowners and communities we serve. Leads brand communication and marketing, helping people understand our services and how to get started.",
  },
];

export default function AboutPage() {
  return (
    <>
      <PageHeading
        title="Our care for your home continues after the keys."
        description="From American Veterans Realty Group to AV Services, our next chapter brings home repair and maintenance into the story."
      />
      <section className="py-14 lg:py-24" aria-label="Our story">
        <Container>
          <AboutStory chapters={chapters} />
        </Container>
      </section>
      <section className="border-y border-line bg-paper py-16 lg:py-20">
        <Container>
          <div className="max-w-[650px]">
            <SectionLabel>WHAT THAT MEANS FOR YOU</SectionLabel>
            <h2 className="mt-5 text-4xl leading-tight">
              A clear next step.
              <br />
              Someone to coordinate it.
            </h2>
            <p className="mt-5 text-base">
              A coordinated process, clear estimates, and communication as the work moves forward.
              Your approval stays at the heart of it.
            </p>
          </div>
          <ol className="mt-10 grid gap-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {process.map((step, index) => (
              <li key={step.title} className="border-t border-slate-300 pt-6">
                <div className="flex items-center justify-between">
                  <span className="grid size-12 place-items-center rounded-full border border-line bg-white text-brand">
                    <Icon name={step.icon} className="size-6" />
                  </span>
                  <span className="font-mono text-xs text-muted">0{index + 1}</span>
                </div>
                <h3 className="mt-5 text-xl">{step.title}</h3>
                <p className="mt-3 text-base">{step.text}</p>
              </li>
            ))}
          </ol>
          <TextLink href="/how-it-works" className="mt-9">
            See how it works
            <Icon name="arrow" className="size-5" />
          </TextLink>
        </Container>
      </section>
      <section className="py-16 lg:py-24">
        <Container>
          <div className="max-w-[620px]">
            <SectionLabel>THE PEOPLE BEHIND IT</SectionLabel>
            <h2 className="mt-5 text-4xl leading-tight">People who care about home.</h2>
            <p className="mt-5 text-base">
              Meet the people behind our next chapter, from the direction of the business to the
              everyday customer experience.
            </p>
          </div>
          <div className="mt-10 grid gap-6 sm:grid-cols-3">
            {team.map((person) => (
              <article
                key={person.name}
                className="rounded-md border border-line bg-white p-6 lg:p-8"
              >
                <div className="mb-6 flex aspect-[5/3] items-center justify-center rounded bg-paper">
                  <span className="grid size-20 place-items-center rounded-full border border-line bg-white text-slate-400">
                    <Icon name="user" className="size-10" />
                  </span>
                </div>
                <h3 className="text-2xl">{person.name}</h3>
                <p className="mt-2 text-sm font-medium text-brand">{person.role}</p>
                <p className="mt-4 text-base leading-relaxed">{person.description}</p>
              </article>
            ))}
          </div>
        </Container>
      </section>
      <ServiceBanner />
    </>
  );
}
