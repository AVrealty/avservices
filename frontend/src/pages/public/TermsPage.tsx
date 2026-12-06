import { LegalPage, type LegalSection } from "@/components/public/LegalPage";

const sections: LegalSection[] = [
  {
    id: "about-these-terms",
    title: "About these terms",
    paragraphs: [
      "These terms describe the use of the AV Services website and its home repair and maintenance service-request platform. AV Services is the home services brand associated with American Veterans Realty Group.",
      "Please read these terms before creating an account or submitting a request. The scope, price, and other details of a particular job are set out in its estimate and any separate written service agreement. Contact our team if you have questions before approving work.",
    ],
  },
  {
    id: "accounts",
    title: "Your account and information",
    paragraphs: [
      "Provide accurate contact, property, and service information, and keep your account details up to date. Keep your sign-in details private and contact us if you suspect someone has accessed your account without permission.",
      "Only submit requests for a property where you are authorized to arrange the work. Technician registration does not by itself authorize access to customer information or guarantee assignments.",
    ],
  },
  {
    id: "requests-and-availability",
    title: "Requests and availability",
    paragraphs: [
      "Submitting a service request allows our team to review your needs; it does not confirm an appointment, a final price, or acceptance of the job. Availability depends on the service, property location, technician availability, and any required inspection or parts.",
      "This website is not an emergency response service. References to emergency repairs do not promise 24-hour dispatch or a guaranteed response time. For immediate danger, contact the appropriate emergency service or utility provider.",
    ],
  },
  {
    id: "estimates-and-work",
    title: "Estimates, approval, and parts",
    paragraphs: [
      "Some services require an inspection before an estimate can be prepared. Review the proposed work and price carefully. Service work proceeds after approval of the current estimate and coordination of the required technician, appointment, and parts.",
      "Changes to an approved estimate are returned for your review. Where customer-purchased parts are required, follow the details provided for your request and confirm when the parts are ready. Ask the team about suitability before purchasing if anything is unclear.",
    ],
  },
  {
    id: "completion-and-payment",
    title: "Completion and payment",
    paragraphs: [
      "Technicians document completed work for staff review and customer confirmation. Review the completion information and report any concerns through your request so the team can arrange follow-up.",
      "Payment is based on the approved estimate and payment details supplied for the job. Online payments are processed through Stripe. Cash payments require staff confirmation of receipt. Requests are closed after the required completion confirmations and full payment have been recorded.",
    ],
  },
  {
    id: "changes-and-concerns",
    title: "Scheduling changes and service concerns",
    paragraphs: [
      "Contact the team promptly if you need to change an appointment, cancel a request, dispute a charge, or raise a concern about completed work. Any applicable cancellation, refund, or warranty terms should be reviewed in the written terms supplied for your particular job. Ask for clarification before approving work if those details are not clear.",
      "Nothing on this page limits rights or remedies that cannot be excluded under applicable law.",
    ],
  },
  {
    id: "responsible-use",
    title: "Responsible use and uploads",
    paragraphs: [
      "Use the website lawfully. Do not impersonate another person, attempt to access another account, interfere with the service, or upload harmful or unlawful material.",
      "Upload only photos, videos, and other information you are authorized to share. Avoid including unrelated people, private documents, access codes, or other unnecessary sensitive information. Submitted material is used to assess, coordinate, and document your service request as described in the Privacy Policy.",
    ],
  },
  {
    id: "website-and-updates",
    title: "Website information and updates",
    paragraphs: [
      "Service descriptions provide general information; the approved estimate defines the work for your request. The website may occasionally be unavailable for maintenance or technical reasons. Contact the team if you cannot access information needed for an active job.",
      "Links to third-party websites lead to services with their own terms and privacy practices. We may update this page to reflect changes to the website or service process. The last-updated date identifies the latest revision; changes do not by themselves replace an existing approved estimate or signed service agreement.",
    ],
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms & Conditions"
      description="Information about using AV Services, requesting work, approving estimates, and managing your service."
      sections={sections}
    />
  );
}
