import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HomeWorkflow } from "../src/components/public/HomeWorkflow";
import { gsap } from "gsap";

describe("Home workflow", () => {
  let scrollOffset: number;
  let reducedMotion: boolean;
  let mobile: boolean;
  let scheduled: FrameRequestCallback | undefined;

  beforeEach(() => {
    scrollOffset = 0;
    reducedMotion = false;
    mobile = false;
    scheduled = undefined;
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: reducedMotion,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        scheduled = callback;
        return 1;
      }),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const isBadge = this.tagName === "SPAN";
      const index = Number(this.textContent) - 1;
      return {
        left: isBadge ? (mobile ? 0 : index % 2 === 0 ? 540 : 660) : 0,
        top: (isBadge ? 200 + index * 400 : 100) - scrollOffset,
        width: isBadge ? 36 : 1200,
        height: isBadge ? 36 : 1600,
      } as DOMRect;
    });
  });

  function openWorkflow() {
    const view = render(
      <MemoryRouter>
        <HomeWorkflow />
      </MemoryRouter>,
    );
    act(() => scheduled?.(0));
    return view;
  }

  it("shows four ordered stages, the parts requirement, and the full-process link", () => {
    reducedMotion = true;
    openWorkflow();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent),
    ).toEqual([
      "Submit your issue",
      "Inspection & estimate",
      "Approve & schedule",
      "Repair & review",
    ]);
    expect(
      screen.getByText(/You purchase the specified replacement parts independently/),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: /See the full process/ })).toHaveAttribute(
      "href",
      "/how-it-works",
    );
  });

  it("keeps the next card hidden until its connector arrives and hides it again when scrolling back", () => {
    scrollOffset = -100;
    openWorkflow();
    const heading = screen.getByText("Inspection & estimate");
    const card = heading.parentElement!.parentElement!;
    expect(card).toHaveStyle({ visibility: "hidden", opacity: "0" });
    scrollOffset = -10;
    act(() => {
      fireEvent.scroll(window);
      scheduled?.(0);
    });
    expect(card).toHaveStyle({ visibility: "hidden" });
    scrollOffset = 10;
    act(() => {
      fireEvent.scroll(window);
      scheduled?.(0);
      gsap.getTweensOf(card).forEach((tween) => tween.progress(1));
    });
    expect(card).toHaveStyle({ visibility: "visible", opacity: "1" });
    scrollOffset = -100;
    act(() => {
      fireEvent.scroll(window);
      scheduled?.(0);
      gsap.getTweensOf(card).forEach((tween) => tween.progress(1));
    });
    expect(card).toHaveStyle({ visibility: "hidden", opacity: "0" });
  });

  it("draws the connector with scroll and recalculates its geometry on mobile resize", () => {
    const { container } = openWorkflow();
    const paths = container.querySelectorAll<SVGPathElement>("path[stroke-dasharray]");
    expect(paths).toHaveLength(3);
    expect(paths[0].getAttribute("d")).toBe("M 558 118 C 558 318 678 318 678 518");
    expect(Number(paths[1].style.strokeDashoffset)).toBeGreaterThan(0);
    scrollOffset = 900;
    act(() => {
      fireEvent.scroll(window);
      scheduled?.(0);
    });
    expect(paths[1].style.strokeDashoffset).toBe("0");
    mobile = true;
    act(() => fireEvent.resize(window));
    expect(paths[0].getAttribute("d")).toBe("M 18 118 C 18 318 18 318 18 518");
  });

  it("shows complete connectors without drawing animation for reduced motion", () => {
    reducedMotion = true;
    const { container } = openWorkflow();
    for (const path of container.querySelectorAll<SVGPathElement>("path[stroke-dasharray]")) {
      expect(path.style.strokeDashoffset).toBe("0");
    }
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(4);
  });
});
