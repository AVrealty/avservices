import { Icon } from "@/components/common/Icon";
import { ButtonLink } from "@/components/common/ButtonLink";
import { Container } from "@/components/common/Container";
import { SectionLabel } from "@/components/common/SectionLabel";

export function ServiceBanner() {
  return (
    <section className="bg-navy-soft py-12 text-white lg:py-16">
      <Container className="flex flex-col items-start justify-between gap-7 md:flex-row md:items-center">
        <div>
          <SectionLabel light>ONE LESS THING ON YOUR LIST</SectionLabel>
          <h2 className="mt-4 text-3xl leading-tight lg:text-[38px]">Let’s take care of home.</h2>
          <p className="mt-4 text-base text-slate-300">
            Tell us what needs attention. We’ll help you find the next step.
          </p>
        </div>
        <ButtonLink href="/request-service" variant="white" className="shrink-0">
          Request a service
          <Icon name="diagonal" className="size-5" />
        </ButtonLink>
      </Container>
    </section>
  );
}
