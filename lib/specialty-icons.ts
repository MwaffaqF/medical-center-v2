/** The icons a specialty can show. Keys are stored in Specialty.icon. */
export const SPECIALTY_ICONS = [
  "stethoscope",
  "tooth",
  "smile",
  "heart",
  "baby",
  "eye",
  "bone",
  "brain",
  "ear",
  "female",
  "skin",
  "syringe",
  "pill",
  "microscope",
  "activity",
  "physio",
] as const;
export type SpecialtyIconKey = (typeof SPECIALTY_ICONS)[number];

export function isSpecialtyIcon(value: unknown): value is SpecialtyIconKey {
  return typeof value === "string" && (SPECIALTY_ICONS as readonly string[]).includes(value);
}

/** Guesses an icon from the specialty's names (as in v1), when the manager has not chosen one. */
const RULES: [RegExp, SpecialtyIconKey][] = [
  [/cosmet|aesthet|smile|تجميل/, "smile"],
  [/dent|teeth|tooth|oral|orthodont|implant|أسنان|سن/, "tooth"],
  [/cardio|heart|قلب/, "heart"],
  [/pediat|paediat|child|neonat|أطفال/, "baby"],
  [/ophthal|eye|optom|عيون|عين/, "eye"],
  [/derma|skin|جلد/, "skin"],
  [/physio|rehab|علاج فيزيائي/, "physio"],
  [/ortho|bone|joint|rheumat|عظم|مفاصل/, "bone"],
  [/gyn|obstet|women|matern|نسائية|توليد/, "female"],
  [/neuro|brain|psych|أعصاب|نفس/, "brain"],
  [/\bent\b|ear|otolar|nose|throat|أذن|أنف|حنجرة/, "ear"],
  [/lab|analys|مخبر|تحاليل/, "microscope"],
];

export function specialtyIcon(s: { icon: string | null; slug?: string; nameAr?: string; nameEn?: string | null }): SpecialtyIconKey {
  if (isSpecialtyIcon(s.icon)) return s.icon;
  const text = `${s.slug ?? ""} ${s.nameEn ?? ""} ${s.nameAr ?? ""}`.toLowerCase();
  return RULES.find(([re]) => re.test(text))?.[1] ?? "stethoscope";
}
