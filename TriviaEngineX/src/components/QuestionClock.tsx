import { memo, useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { sound } from '../utils/sound';
import { getServerNow } from '../utils/serverClock';

interface QuestionClockProps {
  startedAt: number;
  timeLimit: number;
  host?: boolean;
  onExpire?: () => void;
}

// Only the clock commits a countdown update; question text and answers stay still.
export const QuestionClock = memo(function QuestionClock({ startedAt, timeLimit, host = false, onExpire }: QuestionClockProps) {
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;
  const remaining = () => Math.min(timeLimit, Math.max(0, Math.ceil((startedAt + timeLimit * 1000 - getServerNow()) / 1000)));
  const [seconds, setSeconds] = useState(remaining);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let lastSecond = -1;
    const deadline = startedAt + timeLimit * 1000;
    const tick = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      const left = Math.max(0, deadline - getServerNow());
      const second = Math.min(timeLimit, Math.ceil(left / 1000));
      setSeconds(second);
      if (host && second !== lastSecond && lastSecond >= 0 && second > 0) {
        if (second <= 5) sound.playUrgentTick();
        else sound.playTick();
      }
      lastSecond = second;
      if (!left) expireRef.current?.();
      if (left > 0) timer = setTimeout(tick, Math.max(16, left - (second - 1) * 1000 + 8));
    };
    const sync = () => {
      if (barRef.current) {
        barRef.current.style.setProperty('--clock-seek', `${-Math.max(0, getServerNow() - startedAt)}ms`);
      }
      tick();
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('quiz-clock-sync', sync);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', sync); window.removeEventListener('quiz-clock-sync', sync); };
  }, [startedAt, timeLimit, host]);

  const urgent = seconds <= 5;
  if (!host) return <span className="player-clock flex items-center gap-1 text-amber-400 font-bold tabular-nums" role="timer" aria-label="Time remaining"><Clock className="w-3.5 h-3.5" /><span>{seconds}s</span></span>;
  return <>
    <div className="question-time-track" aria-hidden="true"><div key={startedAt} ref={barRef} className={`question-time-fill ${urgent ? 'is-urgent' : ''}`} style={{ '--clock-duration': `${timeLimit * 1000}ms` } as React.CSSProperties} /></div>
    <div className="mt-6 flex items-center gap-2"><div role="timer" aria-label="Time remaining" className={`w-14 h-14 rounded-full flex items-center justify-center font-display font-black text-2xl tabular-nums border-2 ${urgent ? 'bg-rose-500/20 border-rose-500 text-rose-300' : 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300'}`}>{seconds}</div>
      <div className="text-left text-xs text-slate-400"><div className="flex items-center gap-1 text-slate-300 font-semibold"><Clock className="w-3 h-3" /><span>Seconds Left</span></div><p className="text-[11px] text-amber-400">Faster answers = More points</p></div>
    </div>
  </>;
});
