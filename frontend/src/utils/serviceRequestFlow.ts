import type { ServiceRequestDraft } from "@/types/serviceRequest";

export function createServiceRequestDraft(): ServiceRequestDraft {
  return {
    submissionKey: crypto.randomUUID(),
    categoryIds: [],
    description: "",
    priority: "normal",
    address: "",
    city: "",
    postalCode: "",
    location: null,
    timing: "",
    attachments: [],
  };
}

export function serviceRequestAuthPath(mode: "login" | "register") {
  return `/${mode}?intent=service-request&redirect=%2Frequest-service`;
}

export function isServiceRequestAuthFlow(params: URLSearchParams) {
  return (
    params.get("intent") === "service-request" && params.get("redirect") === "/request-service"
  );
}
