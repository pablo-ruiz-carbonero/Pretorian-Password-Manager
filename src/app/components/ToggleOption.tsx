interface ToggleOptionProps {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}

export function ToggleOption({ checked, label, onChange }: ToggleOptionProps) {
  return (
    <label className="checkbox-option">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
