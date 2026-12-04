import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';

export function Field({
  label,
  hint,
  children,
  className,
  htmlFor,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={cn('grid content-start gap-2', className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

type TextProps = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: ReactNode;
  type?: string;
  placeholder?: string;
  className?: string;
  required?: boolean;
};

export function TextField({ label, value, onChange, hint, type = 'text', placeholder, className, required }: TextProps) {
  const id = useId();
  return (
    <Field label={label} hint={hint} className={className} htmlFor={id}>
      <Input id={id} type={type} value={value} placeholder={placeholder} required={required} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  hint,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  hint?: ReactNode;
  min?: number;
  max?: number;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
      />
    </Field>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  rows = 3,
  hint,
  className,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  hint?: ReactNode;
  className?: string;
  required?: boolean;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} className={className} htmlFor={id}>
      <Textarea id={id} rows={rows} className="field-sizing-fixed" value={value} required={required} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  hint?: ReactNode;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

export function CheckField({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
      <div className="grid gap-1">
        <Label htmlFor={id}>{label}</Label>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

const parseList = (text: string, mode: 'comma' | 'lines') =>
  (mode === 'comma' ? text.split(',') : text.split('\n')).map((s) => s.trim()).filter(Boolean);

export function ListField({
  label,
  value,
  onChange,
  mode = 'comma',
  rows = 3,
  hint,
  className,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  mode?: 'comma' | 'lines';
  rows?: number;
  hint?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const joined = value.join(mode === 'comma' ? ', ' : '\n');
  const [text, setText] = useState(joined);

  // Keep the raw text while typing (trailing commas, blank lines) but follow outside changes.
  useEffect(() => {
    if (JSON.stringify(parseList(text, mode)) !== JSON.stringify(value)) setText(joined);
  }, [joined]);

  const change = (t: string) => {
    setText(t);
    onChange(parseList(t, mode));
  };

  return (
    <Field label={label} hint={hint} className={className} htmlFor={id}>
      {mode === 'comma' ? (
        <Input id={id} value={text} onChange={(e) => change(e.target.value)} />
      ) : (
        <Textarea id={id} rows={rows} className="field-sizing-fixed" value={text} onChange={(e) => change(e.target.value)} />
      )}
    </Field>
  );
}
