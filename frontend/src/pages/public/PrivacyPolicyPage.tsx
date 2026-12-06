import { LegalPage, type LegalSection } from "@/components/public/LegalPage";

const sections: LegalSection[] = [
  {
    id: "scope",
    title: "About this policy",
    paragraphs: [
      "This policy explains how information is handled through the AV Services website and home repair and maintenance platform, associated with American Veterans Realty Group. It covers visitors, customers, and technicians using the platform.",
    ],
  },
  {
    id: "information",
    title: "Information you provide",
    paragraphs: [
      "Account and contact information includes your name, email address, phone numbers, account role, profile details, and sign-in information. If you choose Google sign-in, we receive information needed to identify and authenticate your Google account, such as your account identifier, name, and email address.",
      "Service information includes the property address, location coordinates you choose to provide, requested services, descriptions of issues, photos, videos, appointments, estimates, approvals, completion reports, and feedback. Technician profiles and assignments also contain information needed to coordinate work.",
      "Payment records include amounts, payment status, transaction references, and cash-payment confirmations. Stripe processes online payment details through its payment service.",
    ],
  },
  {
    id: "uses",
    title: "How information is used",
    paragraphs: [
      "Information is used to create and secure accounts, verify contact details, assess service requests, prepare estimates, assign technicians, schedule visits, process and reconcile payments, document completion, and respond to questions or concerns.",
      "We also use information to send account and service-related messages, investigate misuse, troubleshoot technical issues, and maintain records associated with services and payments.",
    ],
  },
  {
    id: "sharing",
    title: "Who receives information",
    paragraphs: [
      "Staff and assigned technicians receive information relevant to their roles in reviewing and carrying out your request. This can include contact details, the service address, uploaded media, and work instructions.",
      "Technology providers support hosting, database storage, email delivery, authentication, media storage, and payments. The platform integrates with Stripe for online payments, Cloudinary for uploaded media, and Google for optional sign-in. These providers receive information needed for the functions you use and handle it under their applicable terms and privacy policies.",
      "Information may also be disclosed when required by law or when necessary to respond to a lawful request, address fraud or misuse, or protect the rights and safety of people involved in a service request.",
    ],
  },
  {
    id: "cookies-and-location",
    title: "Cookies, maps, and browser storage",
    paragraphs: [
      "The website uses cookies to maintain signed-in sessions and support authentication. Browser storage remembers navigation preferences and whether you have acknowledged the cookie notice. Choosing Got it dismisses that notice; it does not give consent to optional tracking. You can reopen the notice from the footer or clear its saved acknowledgement through your browser settings. Blocking cookies can prevent sign-in and other account features from working.",
      "When you choose a current-location feature, your browser asks permission to access your location. You can deny that permission and provide the service location manually. Map providers receive requests needed to display map content, which can include your IP address and the map area being viewed. Website and infrastructure requests can also generate technical information used for security and troubleshooting.",
    ],
  },
  {
    id: "retention",
    title: "Records and security",
    paragraphs: [
      "Account, service, and payment information can remain in records after a job is closed. Retention depends on the type of record, ongoing service needs, dispute handling, and applicable recordkeeping requirements. Closing an account does not necessarily remove all related service or payment records.",
      "The platform uses access controls and authentication to restrict account and service information. No online system can guarantee absolute security. Keep your credentials private and avoid uploading sensitive information that is not needed for the work.",
    ],
  },
  {
    id: "choices",
    title: "Your choices and privacy requests",
    paragraphs: [
      "You can update available profile details through your account and control location permissions in your browser. Contact us using the details below to ask about access, correction, deletion, a copy of your information, or other privacy choices available under applicable law.",
      "We may need to verify your identity before acting on a request. Some information may need to be retained for legal obligations or unresolved services and transactions. If you disagree with our response, reply to request a review or appeal. You can also contact the Texas Attorney General about privacy concerns. Rights and exceptions depend on the law applicable to your request.",
    ],
  },
  {
    id: "updates",
    title: "Other websites and policy updates",
    paragraphs: [
      "This policy describes the AV Services platform. Other websites and services linked from it have their own privacy practices. Review their notices when using those services.",
      "We may update this policy as the platform or its data practices change. The last-updated date shows when this page was revised. Contact us if you have questions about how a change affects your information.",
    ],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      description="How information supports your account, service requests, and payments, and how to contact us about your privacy."
      sections={sections}
    />
  );
}
