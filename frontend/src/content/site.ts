export const site = {
  name: "AV Services",
  parent: "American Veterans Realty Group",
  phone: "(512) 888-4207",
  phoneHref: "tel:+15128884207",
  email: "info@avrealtytx.com",
  parentUrl: "https://avrealtytx.com/",
  copyrightYear: 2026,
};

export const navigation = [
  { href: "/services", label: "Services" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
];

export const serviceLocations = [
  {
    city: "San Antonio",
    address: "155 Bailey Blf, San Antonio, TX 78253",
    href: "https://avrealtytx.com/location/san-antonio",
  },
  {
    city: "Round Rock",
    address: "3000 Joe Dimaggio Blvd Ste 18, Round Rock, TX 78665",
    href: "https://avrealtytx.com/location/round-rock",
  },
  {
    city: "Killeen",
    address: "3404 Zephyr Rd Apt A, Killeen, TX 76543",
    href: "https://avrealtytx.com/location/killeen",
  },
];

export const services = [
  {
    id: "plumbing",
    name: "Plumbing",
    icon: "water",
    description: "Leaks, water heaters, fixtures, and emergency repairs from licensed plumbers.",
    examples: ["Leaks & fixtures", "Water heaters", "Drains"],
  },
  {
    id: "electrical",
    name: "Electrical",
    icon: "bolt",
    description: "Panels, outlets, lighting, and safety fixes from trusted electricians.",
    examples: ["Panels & outlets", "Lighting", "Safety fixes"],
  },
  {
    id: "hvac",
    name: "Heating & Cooling (HVAC)",
    icon: "fan",
    description: "AC and furnace tune-ups, repairs, and replacements before the season turns.",
    examples: ["AC & furnace repairs", "Seasonal tune-ups", "Replacements"],
  },
  {
    id: "landscaping",
    name: "Landscaping & Lawn",
    icon: "leaf",
    description: "Mowing, cleanups, irrigation, and seasonal yard care to keep curb appeal high.",
    examples: ["Lawn care", "Irrigation", "Seasonal cleanups"],
  },
  {
    id: "handyman",
    name: "Handyman & Repairs",
    icon: "tool",
    description: "Drywall, doors, mounting, punch-list items — the small jobs that add up.",
    examples: ["Drywall & doors", "Mounting", "Punch-list repairs"],
  },
  {
    id: "painting",
    name: "Painting",
    icon: "paint",
    description: "Interior and exterior painting that refreshes a home inside and out.",
    examples: ["Interiors", "Exteriors", "Room refreshes"],
  },
  {
    id: "pest-control",
    name: "Pest Control",
    icon: "shield",
    description: "Inspections and treatment for termites, rodents, and seasonal pests.",
    examples: ["Inspections", "Termites & rodents", "Seasonal treatment"],
  },
  {
    id: "cleaning",
    name: "House Cleaning",
    icon: "spark",
    description: "Deep cleans, move-in/move-out, and recurring service.",
    examples: ["Deep cleaning", "Move-in / move-out", "Recurring cleaning"],
  },
  {
    id: "roofing",
    name: "Roofing & Gutters",
    icon: "roof",
    description: "Roof repairs, leak fixes, and gutter cleaning from vetted local crews.",
    examples: ["Roof repairs", "Leak fixes", "Gutter cleaning"],
  },
  {
    id: "appliances",
    name: "Appliance Repair",
    icon: "appliance",
    description: "Fast diagnosis and repair for major household appliances.",
    examples: ["Diagnosis", "Major appliances", "Repairs"],
  },
];

export const steps = [
  {
    title: "Tell us what needs attention.",
    short: "Submit your issue",
    icon: "mail",
    summary: "Tell us what needs fixing and where you need help.",
    description:
      "Describe the issue. The team reviews your needs and coordinates a technician’s inspection.",
    detail:
      "A little context goes a long way: the type of issue, where it is happening, and when you first noticed it.",
  },
  {
    title: "A closer look. A clear estimate.",
    short: "Inspection & estimate",
    icon: "eye",
    summary: "A technician checks the issue. Staff prepare your estimate.",
    description:
      "After inspection, staff prepare an estimate. You review the recommended work and approve it before repairs begin.",
    detail:
      "You stay in control of the decision. A revised estimate returns to you for approval when the proposed work changes.",
  },
  {
    title: "Get ready for the repair.",
    short: "Approve & schedule",
    icon: "check",
    summary: "Approve the estimate. Staff schedule once your parts are ready.",
    description:
      "Purchase the specified replacement parts and confirm they are ready. Staff then coordinate your repair appointment.",
    detail:
      "The inspection identifies the parts needed. Parts are purchased independently by the customer, rather than through this website.",
  },
  {
    title: "Finish with everything in order.",
    short: "Repair & review",
    icon: "tool",
    summary: "Your technician completes the repair. Staff review the work.",
    description:
      "The technician documents the work. Staff review completion before closing the request.",
    detail:
      "The completion report records the work performed, giving staff the details they need to verify the repair.",
  },
];
