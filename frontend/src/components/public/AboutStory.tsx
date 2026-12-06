import { Fragment, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/common/Icon";
import { SectionLabel } from "@/components/common/SectionLabel";
import { TextLink } from "@/components/common/TextLink";
import { site } from "@/content/site";

type Chapter = {
  label: string;
  title: string;
  paragraphs: string[];
  image: string;
  alt: string;
  caption: string;
};

const chapterNames = ["Where we began", "Beyond the keys", "AV Services"];

export function AboutStory({ chapters }: { chapters: Chapter[] }) {
  const cards = useRef<(HTMLElement | null)[]>([]);
  const markers = useRef<(HTMLDivElement | null)[]>([]);
  const progressBar = useRef<HTMLElement | null>(null);
  const [stacked, setStacked] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const media = window.matchMedia(
      "(min-width: 1024px) and (prefers-reduced-motion: no-preference)",
    );
    const elements = cards.current.filter((card): card is HTMLElement => card !== null);
    const navigation = progressBar.current;
    let frame = 0;
    const update = () => {
      frame = 0;
      // Only pin cards when their actual content fits below the navigation.
      const canStack =
        media.matches &&
        elements.every(
          (card, index) => card.offsetHeight + 192 + index * 12 + 16 <= window.innerHeight,
        );
      setStacked(canStack);
      let current = 0;
      // Flow markers never stick or scale, so the scroll measurements stay stable.
      const positions = markers.current.map(
        (marker) => marker?.getBoundingClientRect().top ?? Infinity,
      );
      // Release the bar as soon as the last chapter reaches its pinned position.
      // Its flow marker keeps moving even while the cards are sticky.
      if (navigation) {
        const lastTop = 192 + (elements.length - 1) * 12;
        const release = Math.min(0, (positions[elements.length - 1] ?? Infinity) - lastTop);
        if (canStack) navigation.style.transform = `translateY(${release}px)`;
        else navigation.style.removeProperty("transform");
      }
      elements.forEach((card, index) => {
        const top = canStack ? 192 + index * 12 : Math.min(window.innerHeight * 0.35, 280);
        if (positions[index] <= top + 80) current = index;
        const nextTop = positions[index + 1] ?? Infinity;
        const overlap = Math.max(
          0,
          Math.min(1, (top + card.offsetHeight - nextTop) / Math.max(card.offsetHeight, 1)),
        );
        if (canStack) card.style.transform = `scale(${1 - overlap * 0.045})`;
        else card.style.removeProperty("transform");
      });
      setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    media.addEventListener("change", schedule);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    elements.forEach((card) => observer?.observe(card));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      media.removeEventListener("change", schedule);
      observer?.disconnect();
      elements.forEach((card) => card.style.removeProperty("transform"));
      navigation?.style.removeProperty("transform");
    };
  }, []);

  return (
    <div>
      <nav
        ref={progressBar}
        aria-label="Our story chapters"
        className={`mb-8 grid gap-2 rounded-md border border-line bg-white p-3 sm:grid-cols-3 ${stacked ? "sticky top-28 z-30 shadow-sm" : ""}`}
      >
        {chapters.map((chapter, index) => (
          <a
            key={chapter.label}
            href={`#about-chapter-${index + 1}`}
            aria-current={active === index ? "step" : undefined}
            className={`flex items-center gap-3 rounded px-3 py-3 text-sm font-medium transition-colors hover:bg-paper focus-visible:outline-2 focus-visible:outline-brand ${active === index ? "bg-paper text-brand" : "text-muted"}`}
          >
            <span className="font-mono text-xs">0{index + 1}</span>
            {chapterNames[index] ?? chapter.label}
            <span
              aria-hidden="true"
              className={`ml-auto size-1.5 rounded-full ${active === index ? "bg-brand" : "bg-line"}`}
            />
          </a>
        ))}
      </nav>
      <div className="pb-6">
        {chapters.map((chapter, index) => (
          <Fragment key={chapter.label}>
            <div
              id={`about-chapter-${index + 1}`}
              ref={(node) => {
                markers.current[index] = node;
              }}
              className={`h-0 scroll-mt-52 ${index > 0 ? (stacked ? "mt-[20vh]" : "mt-10") : ""}`}
            />
            <article
              ref={(node) => {
                cards.current[index] = node;
              }}
              aria-labelledby={`about-chapter-title-${index + 1}`}
              className={`grid origin-top overflow-hidden rounded-xl border border-line bg-white shadow-sm lg:grid-cols-2 ${stacked ? "sticky shadow-xl" : "relative"}`}
              style={stacked ? { top: 192 + index * 12, zIndex: index + 1 } : undefined}
            >
              <figure className={`flex flex-col bg-paper ${index % 2 === 1 ? "lg:order-2" : ""}`}>
                <div className="relative aspect-4/3 overflow-hidden lg:aspect-auto lg:min-h-[360px] lg:flex-1">
                  <img
                    src={chapter.image}
                    alt={chapter.alt}
                    loading="lazy"
                    className={`size-full lg:absolute lg:inset-0 ${index === 2 ? "object-contain p-6" : "object-cover"}`}
                  />
                </div>
                <figcaption className="border-t border-line px-5 py-4 font-mono text-[11px] tracking-wider text-muted">
                  {chapter.caption}
                </figcaption>
              </figure>
              <div
                className={`flex flex-col justify-center p-6 sm:p-9 lg:p-8 xl:p-10 ${index % 2 === 1 ? "lg:order-1" : ""}`}
              >
                <SectionLabel>{chapter.label}</SectionLabel>
                <h2
                  id={`about-chapter-title-${index + 1}`}
                  className="mt-5 max-w-[470px] text-[clamp(30px,3vw,40px)] leading-[1.15] tracking-tight"
                >
                  {chapter.title}
                </h2>
                <div className="mt-6 max-w-[500px] space-y-4 text-base leading-relaxed">
                  {chapter.paragraphs.map((text) => (
                    <p key={text}>{text}</p>
                  ))}
                </div>
                {index === 0 && (
                  <TextLink
                    href={site.parentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-7 self-start"
                  >
                    Meet American Veterans Realty Group
                    <Icon name="diagonal" className="size-5" />
                  </TextLink>
                )}
                {index === 2 && (
                  <TextLink href="/services" className="mt-7 self-start">
                    Explore our services
                    <Icon name="arrow" className="size-5" />
                  </TextLink>
                )}
              </div>
            </article>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
