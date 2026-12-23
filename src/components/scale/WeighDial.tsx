import React, { useEffect, useMemo, useRef } from 'react';
import { useSpring } from '../../lib/motion';

const SWEEP = 130;
const angle = (kg: number, max: number) => -SWEEP + (Math.min(max * 1.03, Math.max(-max * 0.015, kg)) / max) * 2 * SWEEP;

/** A dial that fits a weight, with room above it. */
export const dialMax = (kg: number) => [50, 100, 200, 500, 1000, 2000, 5000, 10000].find((max) => kg <= max * 0.9) ?? 10000;

interface WeighDialProps {
  kg: number;
  max: number;
  /** Lets people drag the needle */
  onChange?: (kg: number) => void;
  /** Kilograms the needle jumps by while it is dragged */
  step?: number;
  /** Everything below this weight is marked red */
  minimum?: number;
  label?: string;
  className?: string;
}

export const WeighDial: React.FC<WeighDialProps> = ({ kg, max, onChange, step = max / 200, minimum = 0, label, className = '' }) => {
  const svg = useRef<SVGSVGElement>(null);
  const needle = useRef<SVGGElement>(null);
  const figure = useRef<SVGTextElement>(null);
  const scale = useRef(max);
  scale.current = max;
  const draw = (value: number) => {
    needle.current?.setAttribute('transform', `rotate(${angle(value, scale.current)} 150 150)`);
    if (figure.current) figure.current.textContent = String(Math.max(0, Math.round(value * 10) / 10));
  };
  useSpring(kg, draw, 95, 9, 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => draw(kg), [max]);

  const marks = useMemo(() => Array.from({ length: 41 }, (_, i) => {
    const value = (max / 40) * i;
    const [length, width] = i % 10 === 0 ? [20, 4] : i % 2 === 0 ? [13, 2] : [7, 1.2];
    const a = ((angle(value, max) - 90) * Math.PI) / 180;
    return (
      <g key={i}>
        <path d={`M150 22v${length}`} stroke="#14171c" strokeWidth={width} transform={`rotate(${angle(value, max)} 150 150)`} />
        {i % 10 === 0 && <text x={150 + 92 * Math.cos(a)} y={156 + 92 * Math.sin(a)} textAnchor="middle" fontSize="17" fontWeight="650" fill="#14171c">{value}</text>}
      </g>
    );
  }), [max]);

  const drag = (event: React.PointerEvent) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box || !onChange) return;
    const degrees = (Math.atan2(event.clientX - box.left - box.width / 2, box.top + box.height / 2 - event.clientY) * 180) / Math.PI;
    if (Math.abs(degrees) > SWEEP + 16) return;
    const share = (Math.max(-SWEEP, Math.min(SWEEP, degrees)) + SWEEP) / (2 * SWEEP);
    onChange(Math.round((share * max) / step) * step);
  };
  const point = (value: number) => {
    const a = ((angle(value, max) - 90) * Math.PI) / 180;
    return `${150 + 132 * Math.cos(a)} ${150 + 132 * Math.sin(a)}`;
  };

  return (
    <svg
      ref={svg}
      viewBox="0 0 300 306"
      role="img"
      aria-label={label ?? `${kg} kg`}
      className={`${className} ${onChange ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
      onPointerDown={onChange && ((event) => { event.currentTarget.setPointerCapture(event.pointerId); drag(event); })}
      onPointerMove={onChange && ((event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) drag(event); })}
    >
      <circle cx="150" cy="156" r="146" fill="#14171c" fillOpacity=".35" /><circle cx="150" cy="150" r="146" fill="#c8ced6" /><circle cx="150" cy="150" r="137" fill="#fff" />
      {minimum > 0 && <path d={`M${point(0)}A132 132 0 0 1 ${point(minimum)}`} stroke="#c51d1a" strokeWidth="9" fill="none" />}
      {marks}
      <text ref={figure} x="150" y="240" textAnchor="middle" fontSize="54" fontWeight="720" fill="#14171c" />
      <text x="150" y="262" textAnchor="middle" fontSize="16" fontWeight="560" fill="#434a55">kg</text>
      <g ref={needle}>
        <path d="M146.500 176L149 36h2l2.500 140z" fill="#c51d1a" /><circle cx="150" cy="150" r="13" fill="#14171c" /><circle cx="150" cy="150" r="4" fill="#c8ced6" />
      </g>
    </svg>
  );
};
