import { ChevronDown } from "lucide-react";

// The native select owns focus and the menu. The caption and chevron get separate columns.
export default function MarketSelect({ caption, title = caption, ...props }) {
  return (
    <label className="mk-selector" title={title}>
      <span aria-hidden="true">{caption}</span>
      <ChevronDown aria-hidden="true" size={15} strokeWidth={1.7} />
      <select {...props} />
    </label>
  );
}
