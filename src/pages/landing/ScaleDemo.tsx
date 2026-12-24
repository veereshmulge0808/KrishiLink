import React, { useEffect, useRef, useState } from 'react';
import { Slip } from '../../components/scale/Slip';
import { WeighDial } from '../../components/scale/WeighDial';

const PRICE = 26;

/** The weighing at the farm, to try out: drag the needle and the slip follows. */
export const ScaleDemo: React.FC<{ isKn: boolean }> = ({ isKn }) => {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [kg, setKg] = useState(0);

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setSeen(true);
      setKg(61.5);
      watcher.disconnect();
    }, { threshold: 0.45 });
    if (box.current) watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);

  const rupees = (value: number) => `₹${Math.round(value).toLocaleString('en-IN')}`;
  return (
    <div ref={box} className="mx-auto grid w-full max-w-md justify-items-center">
      <WeighDial kg={kg} max={100} step={0.5} onChange={setKg} className="relative z-10 w-[min(20rem,80vw)]" label={isKn ? `ತಕ್ಕಡಿ, ${kg} ಕೆಜಿ` : `Scale showing ${kg} kg`} />
      <div className="min-h-[13.5rem] w-[min(18.5rem,76vw)]">
        {seen && (
          <Slip
            className="-mt-2"
            rows={[
              { label: isKn ? 'ಟೊಮೆಟೊ, ಗ್ರೇಡ್ A' : 'Tomato, grade A', value: `${kg} kg` },
              { label: isKn ? 'ಇಂದಿನ ಬೆಲೆ' : "Today's price", value: `₹${PRICE} / kg` },
              { label: isKn ? 'ಒಟ್ಟು' : 'Amount', value: rupees(kg * PRICE), strong: true },
            ]}
          >
            <p className="mt-2 text-sm">{isKn ? 'ಮಾದರಿ ಚೀಟಿ' : 'Example slip'}</p>
          </Slip>
        )}
      </div>
    </div>
  );
};
