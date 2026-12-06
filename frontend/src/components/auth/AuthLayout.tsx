import homeInteriorImage from "@/assets/images/home-interior.jpg";
import { AuthForm } from "@/components/auth/AuthForm";
import { Icon } from "@/components/common/Icon";
import { Container } from "@/components/common/Container";
import { SectionLabel } from "@/components/common/SectionLabel";
import { TextLink } from "@/components/common/TextLink";
import { useSearchParams } from "react-router-dom";
import { isServiceRequestAuthFlow } from "@/utils/serviceRequestFlow";

export function AuthLayout({ mode }: { mode: "login" | "register" }) {
  const register = mode === "register";
  const [params] = useSearchParams();
  const requestFlow = isServiceRequestAuthFlow(params);
  return (
    <Container className="grid gap-10 py-8 pb-16 lg:grid-cols-[.95fr_1.05fr] lg:gap-20 lg:py-12">
      <div className="sticky top-32 hidden min-h-[700px] overflow-hidden lg:block">
        <img
          src={homeInteriorImage}
          alt="A light-filled living room with a welcoming seating area"
          width={1200}
          height={900}
          className="absolute inset-0 size-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-navy/95 via-navy/20 to-transparent" />
        <div className="absolute inset-x-10 bottom-10 text-white">
          <SectionLabel light>A LITTLE CARE GOES A LONG WAY.</SectionLabel>
          <h2 className="mt-6 text-[46px] leading-tight whitespace-pre-line">
            {register ? "Make yourself\nat home." : "Good to have\nyou back."}
          </h2>
          <p className="mt-5 text-base text-slate-200">
            {register
              ? "A place for customers and technicians to connect with the AV Services team."
              : "Your next home project starts with a clear plan and a helping hand."}
          </p>
          <span className="mt-10 block text-xs text-slate-300">
            AV Services · American Veterans Realty Group
          </span>
        </div>
      </div>
      <div className="mx-auto w-full max-w-[480px] lg:pt-3">
        <TextLink
          href={requestFlow ? "/request-service" : "/"}
          className="mb-8 gap-2 text-sm font-normal text-muted"
        >
          <Icon name="arrow" className="size-4 rotate-180" />
          {requestFlow ? "Back to your service request" : "Back to home"}
        </TextLink>
        <h1 className="text-[clamp(32px,4vw,38px)] leading-tight">
          {register ? "Create your account." : "Welcome back."}
        </h1>
        <p className="mt-3 text-base">
          {requestFlow
            ? "A customer account is required before you can submit your service request."
            : register
              ? "Choose your account type to get started."
              : "Log in as a customer or technician."}
        </p>
        <AuthForm mode={mode} />
      </div>
    </Container>
  );
}
