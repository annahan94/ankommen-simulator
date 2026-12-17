import React from 'react';

interface Props {
  d: string;
  width: number;
  height: number;
}

export default function SvgPath({ d, width, height }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none', overflow: 'visible' }}
    >
      <path d={d} fill="none" stroke="#bbb" strokeWidth={2} strokeDasharray="6 4" />
    </svg>
  );
}
