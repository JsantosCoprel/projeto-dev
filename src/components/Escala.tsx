import { cn } from "@/lib/utils";

/** Escala 1–5 em botões (valor, urgência, criticidade…). */
export function Escala({
  value,
  onChange,
  rotulos,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  rotulos?: [string, string];
  disabled?: boolean;
}) {
  return (
    <div>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            disabled={disabled}
            onClick={() => onChange(n)}
            className={cn(
              "h-8 w-8 rounded-md border text-sm transition-colors",
              n <= value ? "border-white bg-white text-black" : "border-gray-800 text-gray-400 hover:border-gray-600",
            )}
            aria-label={`${n}`}
          >
            {n}
          </button>
        ))}
      </div>
      {rotulos && (
        <div className="mt-1 flex w-[184px] justify-between text-[10px] text-muted-foreground">
          <span>{rotulos[0]}</span>
          <span>{rotulos[1]}</span>
        </div>
      )}
    </div>
  );
}
