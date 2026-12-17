import React from 'react';

type Option = { value: string; label: string; disabled?: boolean };
type Props = { value: string; onChange: (v: string) => void; options: Option[]; testID?: string };

const style = {
  width: '100%',
  padding: '14px 16px',
  border: '1px solid #eee',
  borderRadius: '12px',
  fontSize: '15px',
  fontWeight: '500',
  backgroundColor: '#fff',
  color: '#1A1A1A',
  cursor: 'pointer',
  fontFamily: 'inherit',
  boxSizing: 'border-box' as const,
  marginBottom: '24px',
  appearance: 'auto' as any,
  WebkitAppearance: 'auto' as any,
};

const ce = React.createElement as any;

export default function SelectPicker({ value, onChange, options, testID }: Props) {
  return ce(
    'select',
    { 'data-testid': testID, value, onChange: (e: any) => onChange(e.target.value), style },
    ...options.map(opt => ce('option', { key: opt.value, value: opt.value, disabled: opt.disabled }, opt.label))
  );
}
