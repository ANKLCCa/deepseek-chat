import type { ModelKey, ModelOption } from "../../types";

interface ModelSelectorProps {
  model: ModelKey;
  models: ModelOption[];
  disabled?: boolean;
  onChange: (model: ModelKey) => void;
}

export default function ModelSelector({ model, models, disabled, onChange }: ModelSelectorProps) {
  return (
    <select
      aria-label="选择模型"
      value={model}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as ModelKey)}
      className="cursor-pointer rounded-lg border border-gray-200 bg-[#f7f8fa] px-2.5 py-1 text-xs font-medium text-gray-700 outline-none transition hover:border-brand/40 focus:border-brand disabled:cursor-not-allowed disabled:opacity-50"
    >
      {models.map((item) => (
        <option key={item.key} value={item.key}>
          {item.name}
        </option>
      ))}
    </select>
  );
}
