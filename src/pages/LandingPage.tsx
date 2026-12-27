import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '../components/common/LanguageSwitch';
import { Logo } from '../components/common/Logo';
import { useSeen, WhenSeen } from '../components/common/Seen';
import { CropArt } from '../components/crop/CropIcon';
import { RoundTrip } from '../components/road/RoundTrip';
import { CrateStack } from '../components/scale/CrateStack';
import { useClosingTimes } from '../features/pricing/hooks';
import { sayTime } from '../lib/closing';
import { NightRoad } from './landing/NightRoad';
import { PlaceSigns } from './landing/PlaceSigns';
import { Promises } from './landing/Promises';
import { RouteBoard } from './landing/RouteBoard';
import { ScaleDemo } from './landing/ScaleDemo';
import { WhoPays } from './landing/WhoPays';

const BUY = '/auth/login?mode=register&role=buyer';
const SELL = '/auth/login?mode=register&role=farmer';

const PLACES = {
  collect: [['Kolar', 'ಕೋಲಾರ'], ['Chikkaballapur', 'ಚಿಕ್ಕಬಳ್ಳಾಪುರ'], ['Doddaballapur', 'ದೊಡ್ಡಬಳ್ಳಾಪುರ'], ['Hoskote', 'ಹೊಸಕೋಟೆ']],
  deliver: [['Whitefield', 'ವೈಟ್‌ಫೀಲ್ಡ್'], ['HSR Layout', 'ಎಚ್‌ಎಸ್‌ಆರ್ ಲೇಔಟ್'], ['Jayanagar', 'ಜಯನಗರ'], ['Malleshwaram', 'ಮಲ್ಲೇಶ್ವರಂ']],
};
const HARVEST: CropArt[] = ['tomato', 'beans', 'carrot', 'brinjal', 'cabbage', 'cauliflower', 'onion', 'potato', 'chilli', 'capsicum', 'leaves'];

const button = 'board inline-flex min-h-[56px] items-center justify-center rounded-lg px-6 text-lg font-bold';

/** Painted on word by word. The words stay whole, so Kannada letters keep their shape. */
const Painted: React.FC<{ text: string }> = ({ text }) => (
  <>
    {text.split(' ').map((word, i) => (
      <React.Fragment key={`${word}${i}`}>
        <span className="brush" style={{ '--i': i } as React.CSSProperties}>{word}</span>{' '}
      </React.Fragment>
    ))}
  </>
);

export const LandingPage: React.FC = () => {
  const { i18n } = useTranslation();
  const isKn = i18n.language === 'kn';
  const orderBy = useClosingTimes().order;
  const name = ([en, kn]: string[]) => (isKn ? kn : en);
  const [row, landed] = useSeen<HTMLUListElement>(0.6);
  const [sign, signSeen] = useSeen<HTMLHeadingElement>(1);
  const why = isKn ? 'KrishiLink ಏಕೆ?' : 'Why KrishiLink?';

  const header = (
    <header className="mx-auto flex w-full max-w-[112rem] items-center justify-between gap-2 px-4 py-4 sm:px-8">
      <Logo size="sm" textColor="text-white" />
      <div className="flex shrink-0 items-center gap-2">
        <LanguageSwitch />
        <Link to="/auth/login" className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-lg bg-white px-4 font-semibold text-ink hover:bg-sign-400">
          {isKn ? 'ಲಾಗಿನ್' : 'Log in'}
        </Link>
      </div>
    </header>
  );

  return (
    <div className="bg-white text-ink">
      <NightRoad isKn={isKn} orderBy={orderBy} header={header}>
        <h1 className="lettered max-w-[15ch] text-[clamp(2.6rem,min(8.2vw,11svh),6.25rem)] leading-[.98] text-white [text-shadow:.035em_.035em_0_rgb(var(--trim))]">
          <Painted text={isKn ? 'ತಾಜಾ ತರಕಾರಿ, ಬೆಳಿಗ್ಗೆ ನಿಮ್ಮ ಅಡುಗೆಮನೆಗೆ' : 'Fresh vegetables, in your kitchen by morning'} />
        </h1>
        <p className="mt-4 max-w-lg text-lg leading-snug [text-shadow:0_1px_3px_rgb(0_0_0/.45)] sm:text-xl">
          {isKn
            ? `ಸಣ್ಣ ರೈತರಿಂದ ಬೆಂಗಳೂರಿನ ಹೋಟೆಲ್, ಹಾಸ್ಟೆಲ್ ಮತ್ತು ಅಂಗಡಿಗಳಿಗೆ. ${sayTime(orderBy, true)}ರೊಳಗೆ ಆರ್ಡರ್ ಮಾಡಿ, ಬೆಳಿಗ್ಗೆ 11:30ರೊಳಗೆ ಪಡೆಯಿರಿ.`
            : `Straight from small farms to restaurants, hostels and shops in Bengaluru. Order by ${sayTime(orderBy, false)}, delivered by 11:30 am.`}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to={BUY} className={`${button} bg-sign-400 text-ink hover:bg-sign-300`}>{isKn ? 'ಅಡುಗೆಮನೆಗೆ ಆರ್ಡರ್ ಮಾಡಿ' : 'Order for my kitchen'}</Link>
          <Link to={SELL} className={`${button} bg-white text-ink hover:bg-slate-100`}>{isKn ? 'ನನ್ನ ಬೆಳೆ ಮಾರಿ' : 'Sell my harvest'}</Link>
        </div>
      </NightRoad>

      <section id="route" className="teeth bg-primary px-5 py-16 text-white [--teeth:rgb(var(--body-600))] sm:px-8 lg:py-24">
        <div className="mx-auto max-w-[112rem]">
          <h2 className="lettered max-w-[18ch] text-[clamp(2.25rem,5vw,4rem)] leading-none">
            {isKn ? 'ಲಾರಿ ಎಲ್ಲಿದೆ ಎಂದು ನೋಡುತ್ತಿರಿ' : 'Watch the lorry on the real road'}
          </h2>
          <p className="mb-8 mt-4 max-w-2xl text-lg text-blue-100">
            {isKn
              ? 'ಚಾಲಕರ ಫೋನ್ ಸ್ಥಳ ಕಳುಹಿಸುತ್ತದೆ. ಖರೀದಿದಾರರು ಮತ್ತು ರೈತರು ತಮ್ಮ ಕಡೆಗೆ ಬರುವ ಲಾರಿಯನ್ನು ನೋಡಬಹುದು. ನಾವು ಸಂಗ್ರಹಿಸುವ ನಾಲ್ಕು ಊರುಗಳಿಂದ ಮಾದರಿ ದಾರಿಗಳು ಇಲ್ಲಿವೆ: ರಸ್ತೆಗಳು ನಿಜವಾದವು, ತೂಕ ಮತ್ತು ಸಮಯ ಉದಾಹರಣೆಗೆ ಮಾತ್ರ.'
              : 'The driver’s phone sends its position, and buyers and farmers see the lorry come towards them. Here is an example trip from each of the four places we collect in: the roads are real, the loads and times are made up. Pick a place, or a stop to see the lorry arrive.'}
          </p>
          <RouteBoard isKn={isKn} />
        </div>
      </section>

      <section id="weighing" className="teeth bg-sign-400 px-5 py-16 [--teeth:rgb(var(--sign-400))] sm:px-8 lg:py-24">
        <div className="mx-auto grid max-w-[112rem] items-center gap-10 lg:grid-cols-2">
          <div>
            <h2 className="lettered max-w-[14ch] text-[clamp(2.25rem,5vw,4rem)] leading-none">
              {isKn ? 'ತೂಕ ನಿಮ್ಮ ಕಣ್ಣ ಮುಂದೆ' : 'The farmer sees every kilogram'}
            </h2>
            <p className="mt-5 max-w-md text-lg">
              {isKn
                ? 'ಲಾರಿ ತೋಟಕ್ಕೆ ಬಂದಾಗ ತೂಕ ಮಾಡುತ್ತೇವೆ, ಹಬ್‌ನಲ್ಲಿ ಮತ್ತೊಮ್ಮೆ ಪರಿಶೀಲಿಸುತ್ತೇವೆ. ರೈತರ ದಿನದ ಚೀಟಿಯಲ್ಲಿ ಒಪ್ಪಿದ ತೂಕ ಮತ್ತು ಪಾವತಿಸುವ ಮೊತ್ತ ಇರುತ್ತದೆ.'
                : 'Crates are weighed when the lorry reaches the farm and checked again at the hub. The daily statement shows the accepted weight and what we pay for it.'}
            </p>
            <p className="mt-4 max-w-md font-semibold">{isKn ? 'ಮುಳ್ಳನ್ನು ಎಳೆದು ನೋಡಿ.' : 'Try it: drag the needle.'}</p>
          </div>
          <ScaleDemo isKn={isKn} />
        </div>
      </section>

      <WhoPays isKn={isKn} />

      <section id="places" className="px-5 py-16 sm:px-8 lg:py-24">
        <div className="mx-auto max-w-[112rem]">
          <h2 className="lettered text-[clamp(2.25rem,5vw,4rem)] leading-none">{isKn ? 'ನಾವು ಎಲ್ಲಿದ್ದೇವೆ' : 'Where we drive'}</h2>
          <div className="mt-8 grid gap-12 md:grid-cols-2">
            <PlaceSigns title={isKn ? 'ಇಲ್ಲಿಂದ ಸಂಗ್ರಹಿಸುತ್ತೇವೆ' : 'We collect around'} places={PLACES.collect.map(name)} arrow="in" />
            <PlaceSigns title={isKn ? 'ಇಲ್ಲಿಗೆ ತಲುಪಿಸುತ್ತೇವೆ' : 'We deliver from hubs in'} places={PLACES.deliver.map(name)} arrow="out" />
          </div>
          <ul ref={row} className={`crop-row mt-14 grid grid-cols-6 justify-items-center gap-y-4 md:grid-cols-11 ${landed ? 'landed' : ''}`} aria-hidden="true">
            {HARVEST.map((crop, i) => (
              <li key={crop} className={`hop-over ${i === 10 ? 'max-md:hidden' : ''}`} style={{ '--i': i } as React.CSSProperties}>
                <svg viewBox="0 0 100 100" className="h-12 w-12 sm:h-20 sm:w-20"><use href={`#crop-${crop}`} /></svg>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="why" className="relative overflow-hidden bg-primary-100 px-5 pb-14 pt-16 sm:px-8 lg:pt-24">
        <div className="mx-auto max-w-[112rem]">
          <h2 ref={sign} className={`lettered text-[clamp(2.25rem,5vw,4rem)] leading-none ${signSeen ? '' : 'opacity-0'}`}>
            {signSeen ? <Painted text={why} /> : why}
          </h2>
          <p className="mb-10 mt-4 max-w-xl text-lg">
            {isKn ? 'ಎಲ್ಲರೂ ಓದುವಂತೆ ಲಾರಿಯ ಹಿಂದೆ ಬರೆದ ನಾಲ್ಕು ಮಾತುಗಳು.' : 'Four promises, painted where everyone can read them.'}
          </p>
          <Promises isKn={isKn} />
        </div>
        <div className="tail-road" aria-hidden="true" />
      </section>

      <section className="grid text-white md:grid-cols-2">
        {[
          {
            to: BUY, colour: 'bg-red-600', crop: 'tomato' as CropArt, kg: 100,
            title: isKn ? 'ಅಡುಗೆಮನೆಗೆ' : 'For kitchens',
            text: isKn ? 'ಹೋಟೆಲ್, ಕೇಟರರ್, ಹಾಸ್ಟೆಲ್ ಮತ್ತು ಅಂಗಡಿಗಳಿಗೆ. ಹಿಂದಿನ ಆರ್ಡರ್ ಅನ್ನು ಒಂದೇ ಸಲ ಮತ್ತೆ ಕಳುಹಿಸಿ.' : 'Restaurants, caterers, hostels and shops. Repeat your last order in one tap and pay the price you saw.',
            action: isKn ? 'ಅಡುಗೆಮನೆಗೆ ಆರ್ಡರ್ ಮಾಡಿ' : 'Order for my kitchen',
          },
          {
            to: SELL, colour: 'bg-green-700', crop: 'beans' as CropArt, kg: 60,
            title: isKn ? 'ರೈತರಿಗೆ' : 'For farmers',
            text: isKn ? 'ಕ್ರೇಟ್ ಎಣಿಸಿ ಸಾಕು. ಲಾರಿ ತೋಟಕ್ಕೇ ಬರುತ್ತದೆ. ಕನ್ನಡ ಮತ್ತು ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ.' : 'Count your crates and post them. The lorry comes to the farm. In Kannada and English.',
            action: isKn ? 'ನನ್ನ ಬೆಳೆ ಮಾರಿ' : 'Sell my harvest',
          },
        ].map(({ to, colour, crop, kg, title, text, action }) => (
          <div key={to} className={`${colour} flex flex-col px-5 pb-0 pt-14 sm:px-8 lg:px-14`}>
            <h2 className="lettered text-[clamp(2.25rem,5vw,4rem)] leading-none">{title}</h2>
            <p className="mb-6 mt-4 max-w-md text-lg">{text}</p>
            <Link to={to} className={`${button} self-start bg-sign-400 text-ink hover:bg-sign-300`}>{action}</Link>
            <WhenSeen className="mt-10 h-56 w-full max-w-sm self-center"><CrateStack kg={kg} crop={crop} className="h-full w-full" /></WhenSeen>
          </div>
        ))}
      </section>

      <RoundTrip isKn={isKn} from="chikkaballapur" hour={7.2} left={19.4} traffic maxLorry={330} lorryShare={0.55} className="h-64 sm:h-80" />

      <footer className="bg-ink px-5 py-10 text-slate-200 sm:px-8">
        <div className="mx-auto flex max-w-[112rem] flex-wrap items-center justify-between gap-5">
          <Logo textColor="text-white" />
          <p className="max-w-md text-[.9375rem]">
            {isKn ? 'ಚಾಲಕರ ಮತ್ತು ತಂಡದ ಖಾತೆಗಳನ್ನು ನಮ್ಮ ತಂಡ ತೆರೆಯುತ್ತದೆ. ' : 'Driver and staff accounts are opened by our team. '}
            <Link to="/auth/login" className="font-semibold text-sign-400 underline underline-offset-4">{isKn ? 'ಲಾಗಿನ್' : 'Log in'}</Link>
          </p>
        </div>
      </footer>
    </div>
  );
};
