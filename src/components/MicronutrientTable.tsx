import type { DaySummary, MicronutrientKey } from '../types/nutrition';
import { MICRONUTRIENT_REFERENCES } from '../utils/nutrition';

interface MicronutrientTableProps {
  values: DaySummary['micronutrients'];
}

const orderedKeys: MicronutrientKey[] = [
  'calcium', 'magnesium', 'potassium', 'sodium', 'phosphorus',
  'iron', 'zinc', 'copper', 'manganese', 'iodine', 'selenium',
];

export function MicronutrientTable({ values }: MicronutrientTableProps) {
  return (
    <section className="surface-card overflow-hidden" aria-labelledby="micronutrient-heading" data-testid="daily-micronutrients">
      <div className="border-b border-[#edf0e8] px-4 py-4 sm:px-5">
        <p className="text-[9px] font-bold uppercase tracking-[.15em] text-[#718675]">Micronutriments</p>
        <h3 id="micronutrient-heading" className="mt-1 font-display text-base font-bold text-[#1d3325]">Minéraux et oligo-éléments</h3>
        <p className="mt-1 text-[11px] leading-5 text-[#7b887d]">Apports calculés à partir des aliments et boissons renseignés, rapportés aux références journalières.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-xs">
          <thead className="bg-[#f7f8f3] text-[10px] font-bold uppercase tracking-wide text-[#718075]">
            <tr>
              <th className="px-4 py-3">Nutriment</th>
              <th className="px-3 py-3 text-right">Apport du jour</th>
              <th className="px-3 py-3 text-right">Référence</th>
              <th className="px-4 py-3">Couverture</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#edf0e8]">
            {orderedKeys.map((key) => {
              const reference = MICRONUTRIENT_REFERENCES[key];
              const value = values[key];
              const complete = value.totalEntries > 0 && value.knownEntries === value.totalEntries;
              const hasData = value.knownEntries > 0;
              const percent = hasData ? (value.amount / reference.reference) * 100 : 0;
              const displayedPercent = Math.round(percent);
              return (
                <tr key={key} data-testid={`micronutrient-${key}`}>
                  <th scope="row" className="px-4 py-3 font-semibold text-[#33483a]">
                    {reference.label}
                    <span className="ml-1.5 text-[9px] font-normal text-[#9aa49a]">{reference.source}</span>
                  </th>
                  <td className="px-3 py-3 text-right font-mono-num font-bold text-[#263b2d]">
                    {hasData ? `${value.amount.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${reference.unit}` : '—'}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-[#7b887d]">
                    {reference.reference.toLocaleString('fr-FR')} {reference.unit}
                  </td>
                  <td className="px-4 py-3">
                    {hasData ? (
                      <div className="min-w-32">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="font-mono-num font-bold text-[#33483a]">{displayedPercent}%</span>
                          <span className="text-[9px] text-[#9aa49a]">{value.knownEntries}/{value.totalEntries} prises</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-[#edf1e9]">
                          <div className="h-full rounded-full bg-[#5b9466]" style={{ width: `${Math.min(100, percent)}%` }} />
                        </div>
                        {!complete && <p className="mt-1 text-[9px] text-amber-700">Données partielles</p>}
                      </div>
                    ) : <span className="text-[10px] text-[#9aa49a]">Non renseigné</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-[#edf0e8] px-4 py-3 text-[10px] leading-5 text-[#879187]">
        Références : VNR européennes (règlement UE 1169/2011). Sodium : repère OMS de 2 000 mg/jour. Les pourcentages sont indicatifs et la couverture signale les prises sans donnée minérale.
      </p>
    </section>
  );
}
