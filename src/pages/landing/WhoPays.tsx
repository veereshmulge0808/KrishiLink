import React, { useState } from 'react';
import { FeeSteps } from '../../components/common/FeeSteps';
import { WhenSeen } from '../../components/common/Seen';
import { CrateStack } from '../../components/scale/CrateStack';
import { Slip } from '../../components/scale/Slip';
import { useFees } from '../../features/pricing/hooks';
import { feeFor, FeeStep, feeSum } from '../../lib/fees';
import { formatPaiseToRupees } from '../../lib/format';

const PRICE = 2600; // paise per kg, the same example price as on the scale above

/** How KrishiLink earns, as two slips for one order. The fees are the ones set by the team in Settings. */
export const WhoPays: React.FC<{ isKn: boolean }> = ({ isKn }) => {
  const { data: fees } = useFees();
  const [picked, setPicked] = useState(1);
  if (!fees) return null; // never show a fee that may be wrong

  const { steps, farmer_share_pct: share } = fees;
  // An example order for each step, in whole crates of 20 kg
  const example = (i: number) => Math.max(20, Math.floor((i === 0 ? (steps[1]?.from_kg ?? 100) * 0.7 : steps[i].from_kg * 1.2) / 20) * 20);
  const kg = example(picked);
  const produce = kg * PRICE;
  const fee = feeFor(steps, kg);
  const paid = Math.round((produce * share) / 100);
  const tomato = { label: isKn ? `ಟೊಮೆಟೊ, ${kg} kg × ${formatPaiseToRupees(PRICE)}` : `Tomato, ${kg} kg × ${formatPaiseToRupees(PRICE)}`, value: formatPaiseToRupees(produce) };

  return (
    <section id="price" className="teeth bg-ink px-5 py-16 text-white [--teeth:#14171c] sm:px-8 lg:py-24">
      <div className="mx-auto grid max-w-[112rem] gap-10 lg:grid-cols-[5fr_7fr] lg:items-center">
        <div>
          <h2 className="lettered max-w-[14ch] text-[clamp(2.25rem,5vw,4rem)] leading-none">
            {share === 100
              ? isKn ? 'ರೈತರಿಗೆ ಪೂರ್ತಿ ಬೆಲೆ' : 'The farmer gets the full price'
              : isKn ? `ರೈತರಿಗೆ ಬೆಲೆಯ ${share}%` : `The farmer gets ${share}% of the price`}
          </h2>
          <p className="mt-5 max-w-md text-lg">
            {isKn
              ? 'ಅಡುಗೆಮನೆ ಒಂದು ಶುಲ್ಕ ಕೊಡುತ್ತದೆ. ತೋಟದಿಂದ ತರುವುದು, ಎರಡು ಸಲ ತೂಕ ಮತ್ತು ಬಾಗಿಲಿಗೆ ತಲುಪಿಸುವುದು ಅದರಲ್ಲೇ ಸೇರಿದೆ. ಹೆಚ್ಚು ಆರ್ಡರ್ ಮಾಡಿದರೆ ಕೆಜಿ ಶುಲ್ಕ ಕಡಿಮೆ.'
              : 'The kitchen pays one fee. It covers the trip from the farm, both weighings and delivery to the door. Order more, and the fee per kilogram goes down.'}
          </p>
          <p className="mb-2 mt-6 font-semibold">{isKn ? 'ಆರ್ಡರ್ ಎಷ್ಟು ದೊಡ್ಡದು? ಒಂದನ್ನು ಒತ್ತಿ.' : 'How big is the order? Tap one.'}</p>
          <FeeSteps steps={steps} kg={kg} isKn={isKn} onPick={(step: FeeStep) => setPicked(steps.indexOf(step))} className="max-w-md" />
        </div>
        <WhenSeen className="min-h-[34rem] sm:min-h-[19rem] lg:min-h-[32rem]">
          <div key={kg} className="grid gap-6 sm:grid-cols-2 sm:items-start">
            <Slip
              title={isKn ? 'ಅಡುಗೆಮನೆ ಕೊಡುವುದು' : 'The kitchen pays'}
              rows={[
                tomato,
                { label: isKn ? `ಸೇವೆ ಮತ್ತು ಡೆಲಿವರಿ, ${feeSum(kg, fee)}` : `Service and delivery, ${feeSum(kg, fee)}`, value: formatPaiseToRupees(fee) },
                { label: isKn ? 'ಒಟ್ಟು' : 'Total', value: formatPaiseToRupees(produce + fee), strong: true },
              ]}
            >
              <p className="mt-2 text-sm">{isKn ? 'ಮಾದರಿ ಆರ್ಡರ್' : 'Example order'}</p>
            </Slip>
            <Slip
              title={isKn ? 'ರೈತರು ಪಡೆಯುವುದು' : 'The farmer gets'}
              rows={[
                tomato,
                { label: isKn ? 'ಕಡಿತ' : 'Taken off', value: formatPaiseToRupees(produce - paid) },
                { label: isKn ? 'ಒಟ್ಟು' : 'Total', value: formatPaiseToRupees(paid), strong: true },
              ]}
            >
              <p className="mt-2 text-sm">{isKn ? 'ಹಬ್‌ನಲ್ಲಿ ಸ್ವೀಕರಿಸಿದ ತೂಕಕ್ಕೆ' : 'For the weight accepted at the hub'}</p>
            </Slip>
          </div>
          <CrateStack key={`${kg} crates`} kg={kg} crop="tomato" className="mt-8 hidden h-52 w-72 lg:block" />
        </WhenSeen>
      </div>
    </section>
  );
};
