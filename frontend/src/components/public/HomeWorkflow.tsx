import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { Container } from "@/components/common/Container";
import { Icon } from "@/components/common/Icon";
import { SectionLabel } from "@/components/common/SectionLabel";
import { TextLink } from "@/components/common/TextLink";
import { WorkflowPreview } from "@/components/public/WorkflowPreview";
import { steps } from "@/content/site";

export function HomeWorkflow() {
  const map = useRef<HTMLOListElement | null>(null);
  const badges = useRef<(HTMLSpanElement | null)[]>([]);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const lines = useRef<(SVGPathElement | null)[]>([]);
  const [paths, setPaths] = useState<string[]>([]);

  useEffect(() => {
    const root = map.current;
    if (!root) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let disposed = false;
    const elements = cards.current.filter((card): card is HTMLDivElement => card !== null);
    const revealed = elements.map((_, index) => index === 0);
    const context = gsap.context(() => {
      if (!media.matches) gsap.set(elements.slice(1), { autoAlpha: 0, y: 28, scale: 0.97 });
    }, root);
    let lastReducedMotion = media.matches;
    const draw = () => {
      frame = 0;
      const points = badges.current.map((badge) => badge?.getBoundingClientRect());
      const motionChanged = lastReducedMotion !== media.matches;
      lastReducedMotion = media.matches;
      lines.current.forEach((line, index) => {
        const start = points[index];
        const end = points[index + 1];
        if (!line || !start || !end) return;
        const startY = start.top + start.height / 2;
        const endY = end.top + end.height / 2;
        const progress = media.matches
          ? 1
          : Math.max(
              0,
              Math.min(1, (window.innerHeight * 0.78 - startY) / Math.max(endY - startY, 1)),
            );
        line.style.strokeDashoffset = String(1 - progress);
        const card = elements[index + 1];
        const reached = progress >= 1;
        if (card && (revealed[index + 1] !== reached || motionChanged)) {
          revealed[index + 1] = reached;
          context.add(() => {
            gsap.to(card, {
              autoAlpha: reached ? 1 : 0,
              y: reached ? 0 : 28,
              scale: reached ? 1 : 0.97,
              duration: media.matches || motionChanged ? 0 : reached ? 0.55 : 0.2,
              ease: "power2.out",
              overwrite: "auto",
            });
          });
        }
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const measure = () => {
      if (disposed) return;
      const bounds = root.getBoundingClientRect();
      const points = badges.current.map((badge) => {
        const rect = badge?.getBoundingClientRect();
        return {
          x: rect ? rect.left + rect.width / 2 - bounds.left : 0,
          y: rect ? rect.top + rect.height / 2 - bounds.top : 0,
        };
      });
      setPaths(
        points.slice(0, -1).map((start, index) => {
          const end = points[index + 1];
          const middleY = (start.y + end.y) / 2;
          return `M ${start.x} ${start.y} C ${start.x} ${middleY} ${end.x} ${middleY} ${end.x} ${end.y}`;
        }),
      );
      schedule();
    };
    measure();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resize?.observe(root);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", schedule, { passive: true });
    media.addEventListener("change", schedule);
    void document.fonts?.ready.then(measure);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize?.disconnect();
      context.revert();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", schedule);
      media.removeEventListener("change", schedule);
    };
  }, []);

  return (
    <section
      className="border-y border-line bg-slate-50 py-16 lg:py-20"
      aria-labelledby="home-process-heading"
    >
      <Container>
        <div className="mx-auto max-w-[650px] text-center">
          <div className="flex justify-center">
            <SectionLabel>HOW IT WORKS</SectionLabel>
          </div>
          <h2
            id="home-process-heading"
            className="mt-5 text-[clamp(30px,3.5vw,44px)] leading-tight"
          >
            From the first issue
            <br />
            to the final check.
          </h2>
          <p className="mt-5 text-lg">
            A clear next step, with your approval before repairs begin. Here’s how we help you take
            care of home.
          </p>
        </div>
        <div className="relative mt-12 lg:mt-16">
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full overflow-visible text-brand"
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
          >
            {paths.map((path, index) => (
              <g key={index}>
                <path d={path} className="text-line" stroke="currentColor" />
                <path
                  ref={(node) => {
                    lines.current[index] = node;
                  }}
                  d={path}
                  stroke="currentColor"
                  pathLength="1"
                  strokeDasharray="1"
                />
              </g>
            ))}
          </svg>
          <ol ref={map} className="relative space-y-10 lg:space-y-12">
            {steps.map((step, index) => (
              <li
                key={step.short}
                className={`relative pl-12 lg:w-[46%] lg:pl-0 ${index % 2 === 0 ? "lg:mr-auto" : "lg:ml-auto"}`}
              >
                <span
                  ref={(node) => {
                    badges.current[index] = node;
                  }}
                  className={`absolute top-6 left-0 z-10 grid size-9 place-items-center rounded-full border-4 border-slate-50 bg-brand font-mono text-xs text-white lg:top-1/2 lg:-translate-y-1/2 ${index % 2 === 0 ? "lg:-right-[18px] lg:left-auto" : "lg:-left-[18px]"}`}
                >
                  {index + 1}
                </span>
                <div
                  ref={(node) => {
                    cards.current[index] = node;
                  }}
                  className="overflow-hidden rounded-xl border border-line bg-white shadow-sm sm:grid sm:grid-cols-[.85fr_1fr] lg:grid-cols-1 xl:grid-cols-[.9fr_1fr]"
                >
                  <WorkflowPreview stage={index} />
                  <div className="flex flex-col justify-center p-5 sm:p-6">
                    <span className="font-mono text-[10px] tracking-widest text-brand">
                      STEP 0{index + 1}
                    </span>
                    <h3 className="mt-3 text-[23px] leading-tight">{step.short}</h3>
                    <p className="mt-4 text-[15px] leading-relaxed">{step.summary}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-12 flex flex-col items-start justify-between gap-6 border-t border-line pt-7 sm:flex-row sm:items-center">
          <p className="flex max-w-[650px] items-start gap-3 text-sm">
            <Icon name="tool" className="mt-0.5 size-5 text-brand" />
            <span>
              <strong className="font-medium text-navy">A note about parts.</strong> You purchase
              the specified replacement parts independently. Once you confirm they’re ready, staff
              arrange the repair visit.
            </span>
          </p>
          <TextLink href="/how-it-works" className="shrink-0">
            See the full process
            <Icon name="arrow" className="size-5" />
          </TextLink>
        </div>
      </Container>
    </section>
  );
}
