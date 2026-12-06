import { Link } from "react-router-dom";
import { Container } from "@/components/common/Container";
import { PageHeading } from "@/components/public/PageHeading";
import { site } from "@/content/site";

export type LegalSection = {
  id: string;
  title: string;
  paragraphs: string[];
};

export function LegalPage({
  title,
  description,
  sections,
}: {
  title: string;
  description: string;
  sections: LegalSection[];
}) {
  return (
    <>
      <PageHeading title={title} description={description} />
      <Container className="grid gap-10 py-12 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-20 lg:py-16">
        <aside className="self-start lg:sticky lg:top-32">
          <nav aria-label={`${title} contents`}>
            <p className="mb-4 text-sm font-semibold text-navy">On this page</p>
            <ul className="space-y-3 border-l border-line pl-4">
              {sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="text-sm hover:text-brand hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
        <article className="min-w-0 max-w-[760px]">
          <p className="mb-8 text-sm text-muted">Last updated: November 23, 2026</p>
          <div className="space-y-10">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-32">
                <h2 className="text-2xl leading-snug text-navy">{section.title}</h2>
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="mt-4 text-base leading-7">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
          </div>
          <div className="mt-12 border-t border-line pt-6">
            <h2 className="text-xl text-navy">Questions?</h2>
            <p className="mt-3 leading-7">
              Contact AV Services at{" "}
              <a
                className="break-all underline underline-offset-4 hover:text-brand"
                href={`mailto:${site.email}`}
              >
                {site.email}
              </a>{" "}
              or{" "}
              <a className="underline underline-offset-4 hover:text-brand" href={site.phoneHref}>
                {site.phone}
              </a>
              .
            </p>
            <nav aria-label="Legal pages" className="mt-6 flex flex-wrap gap-x-6 gap-y-3 text-sm">
              <Link
                to="/terms-and-conditions"
                className="underline underline-offset-4 hover:text-brand"
              >
                Terms &amp; Conditions
              </Link>
              <Link to="/privacy-policy" className="underline underline-offset-4 hover:text-brand">
                Privacy Policy
              </Link>
            </nav>
          </div>
        </article>
      </Container>
    </>
  );
}
