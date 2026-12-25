interface SettingsSwitchProps {
  label: string;
  checked: boolean;
  onClick: () => void;
  disabled?: boolean;
  descriptionId?: string;
  /** Put the switch on the right, across the full width. */
  switchAtEnd?: boolean;
}

export function SettingsSwitch({ label, checked, onClick, disabled, descriptionId, switchAtEnd }: SettingsSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={descriptionId}
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center gap-3 text-left text-[0.85rem] text-gray-300 disabled:opacity-60 ${switchAtEnd ? 'w-full flex-row-reverse justify-between' : ''}`}
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-all ${checked
          ? 'bg-drone-primary/90 border-drone-primary'
          : 'bg-drone-surface border-gray-600 toggle-track-off'
          }`}
      >
        <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : 'translate-x-1'}`} />
      </span>
      <span>{label}</span>
    </button>
  );
}
