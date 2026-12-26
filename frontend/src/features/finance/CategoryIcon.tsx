// Match complete names so custom categories cannot be mistaken for chart controls.
const shapes = {
  category: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  income: "M4 5h16v14H4z M4 9h16 M12 11v6 M9 14l3 3 3-3",
  cash: "M4 6a5 3 0 1 0 10 0 5 3 0 1 0-10 0 M4 6v7c0 4 10 4 10 0V6 M4 10c2 3 8 3 10 0 M16 14v7 M13 18h6",
  work: "M3 7h18v14H3z M8 7V3h8v4 M3 12h18 M10 12v3h4v-3",
  interest: "M4 19V5 M4 19h16 M7 14l4-4 4 2 5-7 M16 5h4v4",
  heart: "M12 21S3 15 3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6-9 12-9 12Z",
  groceries: "M4 9l2 11h12l2-11Z M8 9l4-6 4 6 M9 12v5 M15 12v5",
  dining: "M3 3v5a4 4 0 0 0 8 0V3 M7 3v18 M19 3c-4 3-4 9 0 9V3Z M19 12v9",
  clothes: "M8 3l-5 4 3 4 2-2v12h8V9l2 2 3-4-5-4c0 4-8 4-8 0Z",
  recreation: "M7 8h10c5 0 6 12 3 12l-5-4H9l-5 4C1 20 2 8 7 8Z M6 12h4 M8 10v4 M16 12h.01 M18 14h.01",
  gift: "M3 8h18v5H3z M5 13v8h14v-8 M12 8v13 M12 8C3 8 5 1 9 3l3 5c9 0 7-7 3-5Z",
  medical: "M8 3h8v5h5v8h-5v5H8v-5H3V8h5Z",
  medicine: "M5 19a5 5 0 0 1 0-7l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7 0Z M8 9l7 7",
  bills: "M5 3h14v18l-3-2-4 2-4-2-3 2Z M8 7h8 M8 11h8 M8 15h4",
  phone: "M7 2h10v20H7z M10 5h4 M11 19h2",
  digital: "M3 4h18v13H3z M12 17v4 M8 21h8 M10 8l5 3-5 3Z",
  education: "M2 8l10-5 10 5-10 5Z M6 10v7c4 3 8 3 12 0v-7 M22 8v8",
  home: "M3 11l9-8 9 8 M6 9v12h12V9 M10 21v-7h4v7",
  tools: "M14 4a6 6 0 0 0-7 7l-4 4a3 3 0 0 0 4 4l4-4a6 6 0 0 0 9-7l-4 4-4-4 4-4Z",
  furniture: "M5 12V6h14v6 M3 11h4v5h10v-5h4v9H3z M5 20v2 M19 20v2",
  utilities: "M14 2L5 14h6l-1 8L19 9h-6Z",
  transport: "M5 3h14v15H5z M5 11h14 M8 18v3 M16 18v3 M8 15h1 M15 15h1",
  fuel: "M3 21V4h10v17 M3 10h10 M2 21h12 M13 12h3v5a2 2 0 0 0 4 0V7l-3-3 M17 4v5h3",
  insurance: "M12 2l8 3v7c0 5-8 10-8 10S4 17 4 12V5Z M8 11l3 3 5-5",
  car: "M3 12l3-7h12l3 7v7H3z M3 12h18 M6 15h2 M16 15h2 M5 19v3 M19 19v3",
  parking: "M5 3h14v18H5z M10 18V7h3a3 3 0 0 1 0 6h-3",
  vacation: "M3 21h18 M12 21V9 M3 9a9 7 0 0 1 18 0Z M8 9c0-9 8-9 8 0",
} as const;

const categories: Record<string, keyof typeof shapes> = {
  income: "income", wages: "work", "interest/dividends": "interest", miscellaneous: "category",
  "daily living": "heart", groceries: "groceries", "dining out": "dining", "well-being": "heart",
  clothes: "clothes", recreation: "recreation", gifts: "gift", "medical expenses": "medical",
  "health dues": "medical", medicines: "medicine", "bills & subscriptions": "bills",
  "phone plan": "phone", "digital subscriptions": "digital", education: "education", home: "home",
  rent: "home", "tools & equipment": "tools", "furniture & repairs": "furniture", services: "work",
  utilities: "utilities", transportation: "transport", "public transportation": "transport",
  "gas & fuel": "fuel", insurance: "insurance", repairs: "tools", "car wash & services": "car",
  "parking & tolls": "parking", vacations: "vacation",
  salary: "work", dining: "dining", transport: "transport", shopping: "clothes", cash: "cash",
};

export function categoryGlyph(name: string): keyof typeof shapes {
  // The backend formats child paths with " / "; slashes inside names remain intact.
  const leaf = name.split(" / ").at(-1)!.trim().toLowerCase();
  return Object.hasOwn(categories, leaf) ? categories[leaf] : "category";
}

export function CategoryIcon({ name, className = "" }: { name: string; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={shapes[categoryGlyph(name)]} />
  </svg>;
}
