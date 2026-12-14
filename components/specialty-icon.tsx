import { Accessibility, Activity, Baby, Bone, Brain, Ear, Eye, HeartPulse, Microscope, Pill, Smile, Sparkles, Stethoscope, Syringe, Venus, type LucideProps } from "lucide-react";
import type { ComponentType } from "react";
import type { SpecialtyIconKey } from "@/lib/specialty-icons";

/** A simple tooth outline, in the same line style as the other icons. */
function Tooth(props: LucideProps) {
  const { size = 24, strokeWidth = 2, className, ...rest } = props;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...rest}
    >
      <path d="M7.5 3C5 3 3.5 5 3.5 7.5c0 2.2 1 3.6 1.5 5.5.6 2.4.7 5.5 1.6 7.3.5 1 1.8.9 2.2-.2l1.3-4.1c.4-1.3 1.4-1.3 1.8 0l1.3 4.1c.4 1.1 1.7 1.2 2.2.2.9-1.8 1-4.9 1.6-7.3.5-1.9 1.5-3.3 1.5-5.5C20.5 5 19 3 16.5 3c-1.9 0-2.8 1-4.5 1S9.4 3 7.5 3Z" />
    </svg>
  );
}

const ICONS: Record<SpecialtyIconKey, ComponentType<LucideProps>> = {
  stethoscope: Stethoscope,
  tooth: Tooth,
  smile: Smile,
  heart: HeartPulse,
  baby: Baby,
  eye: Eye,
  bone: Bone,
  brain: Brain,
  ear: Ear,
  female: Venus,
  skin: Sparkles,
  syringe: Syringe,
  pill: Pill,
  microscope: Microscope,
  activity: Activity,
  physio: Accessibility,
};

export function SpecialtyIcon({ icon, ...props }: { icon: SpecialtyIconKey } & LucideProps) {
  const Icon = ICONS[icon];
  return <Icon aria-hidden {...props} />;
}
