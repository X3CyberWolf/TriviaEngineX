import type { GameRoom } from '../types/quiz';

export function SectionIntro({ room, onBegin }: { room: GameRoom; onBegin?: () => void }) {
  const section = room.currentSection;
  if (!section) return null;
  return <section aria-label="Section introduction" className="max-w-4xl mx-auto px-4 py-8 flex flex-col gap-5 text-center">
    <div className={`border rounded-3xl overflow-hidden bg-slate-900 ${section.isBonus ? 'border-amber-500/50' : 'border-indigo-500/40'}`}>
      {section.coverImageUrl && <img className="w-full max-h-80 object-contain bg-slate-950" src={section.coverImageUrl} alt={`${section.name} cover`} decoding="async" fetchPriority="low" />}
      <div className="p-6 sm:p-10 flex flex-col items-center gap-4"><span className={`text-xs font-bold uppercase tracking-wider ${section.isBonus ? 'text-amber-300' : 'text-indigo-300'}`}>{section.isBonus ? 'BONUS ROUND' : `SECTION ${section.index}`} · {section.index} OF {room.sectionCount}</span><h1 className="font-display text-3xl sm:text-5xl font-black text-white break-words">{section.name}</h1><p className="text-slate-300 text-sm">{section.questionCount} question{section.questionCount === 1 ? '' : 's'} · {section.minPoints === section.maxPoints ? section.maxPoints.toLocaleString() : `${section.minPoints.toLocaleString()}–${section.maxPoints.toLocaleString()}`} max points per question</p>
      {onBegin ? <button type="button" className="mt-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold text-sm" onClick={onBegin}>Start {section.name}</button> : <p className="text-sm text-slate-400">The host will start this section shortly.</p>}
      </div>
    </div>
  </section>;
}

export function SectionLabel({ room }: { room: GameRoom }) {
  if (!room.currentSection) return null;
  return <div className={`text-xs font-semibold px-3 py-2 rounded-lg border ${room.currentSection.isBonus ? 'border-amber-500/30 bg-amber-500/10 text-amber-300' : 'border-indigo-500/20 bg-indigo-500/10 text-indigo-300'}`}>{room.currentSection.isBonus ? 'BONUS · ' : ''}{room.currentSection.name} · Question {room.currentSection.questionNumber} / {room.currentSection.questionCount}</div>;
}
