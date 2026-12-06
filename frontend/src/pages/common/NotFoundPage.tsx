import { Icon } from "@/components/common/Icon";
import { ButtonLink } from "@/components/common/ButtonLink";
import { Container } from "@/components/common/Container";
import { SectionLabel } from "@/components/common/SectionLabel";
export default function NotFoundPage() {
  return (
    <section className="min-h-[50vh] py-24">
      <Container>
        <SectionLabel>404 / PAGE NOT FOUND</SectionLabel>
        <h1 className="mt-5 text-[clamp(36px,5vw,60px)] leading-tight">
          A little off the beaten path.
        </h1>
        <p className="my-6 text-lg">We couldn’t find that page. Let’s get you back home.</p>
        <ButtonLink href="/">
          Back to home
          <Icon name="arrow" className="size-5" />
        </ButtonLink>
      </Container>
    </section>
  );
}
