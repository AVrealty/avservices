import { Container } from "@/components/common/Container";

export function PageHeading({ title, description }: { title: string; description: string }) {
  return (
    <section className="border-b border-line bg-paper py-12 lg:py-16">
      <Container>
        <h1 className="max-w-[840px] text-[clamp(36px,4.4vw,60px)] leading-[1.12] tracking-[-.045em]">
          {title}
        </h1>
        <p className="mt-6 max-w-[640px] text-base leading-relaxed lg:text-lg">{description}</p>
      </Container>
    </section>
  );
}
