import React, { useState } from 'react';
import { SectionLabel } from '../SectionIntro';
import { QuestionAudioPlayer } from '../QuestionAudioPlayer';
import { QuestionClock } from '../QuestionClock';
import { GameRoom, QuestionAudio } from '../../types/quiz';
import { sound } from '../../utils/sound';
import { Users, FastForward, Clock, QrCode } from 'lucide-react';
import { JoinQRCode } from '../JoinQRCode';

interface HostQuestionProps {
  room: GameRoom;
  hostToken?: string;
  localAudio?: QuestionAudio;
  onRevealQuestion: () => void;
}

const OPTION_STYLES = [
  {
    bg: 'bg-rose-600/90 hover:bg-rose-600 border-rose-500/50',
    shape: '▲',
    shapeBg: 'bg-rose-900/60 text-rose-200',
    name: 'Red',
  },
  {
    bg: 'bg-blue-600/90 hover:bg-blue-600 border-blue-500/50',
    shape: '◆',
    shapeBg: 'bg-blue-900/60 text-blue-200',
    name: 'Blue',
  },
  {
    bg: 'bg-amber-600/90 hover:bg-amber-600 border-amber-500/50',
    shape: '●',
    shapeBg: 'bg-amber-900/60 text-amber-200',
    name: 'Yellow',
  },
  {
    bg: 'bg-emerald-600/90 hover:bg-emerald-600 border-emerald-500/50',
    shape: '■',
    shapeBg: 'bg-emerald-900/60 text-emerald-200',
    name: 'Green',
  },
];

export const HostQuestion: React.FC<HostQuestionProps> = ({ room, onRevealQuestion, hostToken, localAudio }) => {
  const currentQ = room.currentQuestion;
  const timeLimit = currentQ?.timeLimit || 15;
  const totalPlayers = Object.keys(room.teams ?? room.players).length;
  const answeredCount = room.answeredCount ?? Object.keys(room.answers).length;
  const answeredPercentage = totalPlayers > 0 ? (answeredCount / totalPlayers) * 100 : 0;

  const [showQR, setShowQR] = useState(false);
  if (!currentQ) return null;


  return (
    <div className="host-question max-w-6xl mx-auto px-4 py-6 flex flex-col gap-6">
      <SectionLabel room={room} />
      {hostToken && currentQ.audio && <QuestionAudioPlayer audio={currentQ.audio} localAudio={localAudio} startedAt={room.questionStartedAt} endsAt={room.questionStartedAt + room.timeLimit * 1000} />}
      {/* Top Header: Question Counter & Timer */}
      <div className="question-header flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-900/80 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-lg">
        <div className="flex items-center gap-3">
          <span className="px-3 py-1 bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-lg text-xs font-bold uppercase tracking-wider">
            Question {room.currentQuestionIndex + 1} of {(room.questionCount ?? room.quiz.questions.length)}
          </span>
          {currentQ.category && (
            <span className="text-xs text-slate-400">· {currentQ.category}</span>
          )}
        </div>

        {/* Live Incoming Answers Count */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Users className="w-4 h-4 text-indigo-400" />
            <span className="font-bold tabular-nums">
              {answeredCount} / {totalPlayers} {room.teams ? 'entries locked' : 'Answered'}
            </span>
          </div>

          {/* Classic rooms allow new joins during play. */}
          {!room.teams && <button
            onClick={() => {
              sound.playSelect();
              setShowQR(!showQR);
            }}
            title="Show Room Join QR Code"
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors active:scale-95"
          >
            <QrCode className="w-3.5 h-3.5 text-indigo-400" />
            <span className="hidden sm:inline">QR PIN</span>
          </button>}

          {/* Skip Button for Host */}
          <button
            onClick={() => {
              sound.playSelect();
              onRevealQuestion();
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors active:scale-95"
          >
            <FastForward className="w-3.5 h-3.5" />
            <span>End Question</span>
          </button>
        </div>
      </div>

      {/* Floating QR Modal if open */}
      {showQR && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowQR(false)}
        >
          <div onClick={(e) => e.stopPropagation()}>
            <JoinQRCode roomCode={room.code} size={220} />
          </div>
        </div>
      )}

      {/* Main Question Display */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-8 sm:p-12 text-center shadow-2xl relative overflow-hidden flex flex-col items-center justify-center min-h-[220px]">
        <div className="max-w-4xl mx-auto flex flex-col items-center gap-4">
          {currentQ.imageUrl && (
            <div className="rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-950 max-h-60 shadow-lg">
              <img
                src={currentQ.imageUrl}
                alt="Question visual clue"
                className="max-h-60 w-auto object-contain mx-auto"
                referrerPolicy="no-referrer"
              />
            </div>
          )}
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight [text-wrap:balance]">
            {currentQ.text}
          </h2>
        </div>

        <QuestionClock key={room.questionStartedAt} host startedAt={room.questionStartedAt} timeLimit={timeLimit} />
      </div>

      {/* 4 Choices Grid (Full Width, Vibrant Colors & Shapes) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {currentQ.options.map((option, idx) => {
          const style = OPTION_STYLES[idx % OPTION_STYLES.length];
          return (
            <div
              key={idx}
              className={`${style.bg} border rounded-2xl p-5 sm:p-6 text-white flex items-center gap-4 shadow-lg transition-transform`}
            >
              <div
                className={`w-12 h-12 rounded-xl ${style.shapeBg} flex items-center justify-center text-xl font-bold shrink-0 shadow-inner`}
              >
                {style.shape}
              </div>
              <span className="text-lg sm:text-xl font-bold tracking-tight text-white/95 leading-snug">
                {option}
              </span>
            </div>
          );
        })}
      </div>

      {/* Answer Progress Indicator */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-4">
        <span className="text-xs text-slate-400">Submissions received</span>
        <div className="flex-1 max-w-md bg-slate-800 rounded-full h-2 overflow-hidden">
          <div
            className="bg-emerald-500 h-full rounded-full transition-all duration-300"
            style={{ width: `${answeredPercentage}%` }}
          />
        </div>
        <span className="text-xs font-bold text-slate-200 tabular-nums">
          {Math.round(answeredPercentage)}%
        </span>
      </div>
    </div>
  );
};
