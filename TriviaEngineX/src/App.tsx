/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useState, useEffect } from 'react';
import { useQuizSocket, savedQuizSession } from './hooks/useQuizSocket';
import { Quiz } from './types/quiz';
import { loadQuizCollection } from './data/loadQuizCollection';
import { saveCustomQuizzes } from './data/customQuizStorage';
import { scheduleIdle } from './utils/scheduleIdle';
import { loadOptionalFonts } from './utils/devicePreferences';
import { Navbar } from './components/Navbar';
const SectionIntro = lazy(() => import('./components/SectionIntro').then(module => ({ default: module.SectionIntro })));
const HomeHero = lazy(() => import('./components/HomeHero').then(module => ({ default: module.HomeHero })));
const HostLobby = lazy(() => import('./components/HostView/HostLobby').then(module => ({ default: module.HostLobby })));
const loadHostQuestion = () => import('./components/HostView/HostQuestion').then(module => ({ default: module.HostQuestion }));
const HostQuestion = lazy(loadHostQuestion);
const HostReveal = lazy(() => import('./components/HostView/HostReveal').then(module => ({ default: module.HostReveal })));
const HostLeaderboard = lazy(() => import('./components/HostView/HostLeaderboard').then(module => ({ default: module.HostLeaderboard })));
const HostPodium = lazy(() => import('./components/HostView/HostPodium').then(module => ({ default: module.HostPodium })));
import { PlayerJoin } from './components/PlayerView/PlayerJoin';
const loadPlayerGame = () => import('./components/PlayerView/PlayerGame').then(module => ({ default: module.PlayerGame }));
const PlayerGame = lazy(loadPlayerGame);
const QuizEditorModal = lazy(() => import('./components/QuizBuilder/QuizEditorModal').then(module => ({ default: module.QuizEditorModal })));
const DualSimulator = lazy(() => import('./components/DualSimulator').then(module => ({ default: module.DualSimulator })));

type ViewMode = 'home' | 'host' | 'player' | 'builder' | 'split';

export default function App() {
  const [view, setView] = useState<ViewMode>(() => savedQuizSession()?.role ?? (new URLSearchParams(location.search).has('pin') ? 'player' : 'home'));
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [quizzesReady, setQuizzesReady] = useState(false);
  const [hostingProgress, setHostingProgress] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingQuiz, setSavingQuiz] = useState(false);
  useEffect(() => {
    if (view === 'player' || quizzesReady) return;
    let active = true;
    loadQuizCollection().then(collection => {
      if (active) { setQuizzes(collection); setQuizzesReady(true); }
    });
    return () => { active = false; };
  }, [view, quizzesReady]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [view]);
  useEffect(() => view === 'player' ? undefined : scheduleIdle(loadOptionalFonts), [view]);

  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [initialJoinPin, setInitialJoinPin] = useState(() => new URLSearchParams(location.search).get('pin')?.toUpperCase() || '');

  const {
    room,
    player,
    hostToken,
    leaveRoom,
    isConnected,
    connectionError,
    setConnectionError,
    sendMessage,
  } = useQuizSocket();

  useEffect(() => {
    if (room?.status !== 'LOBBY') return;
    return scheduleIdle(() => { void (hostToken ? loadHostQuestion() : loadPlayerGame()).catch(() => {}); });
  }, [room?.code, room?.status, hostToken]);

  const handleHostQuiz = async (quizToHost: Quiz, targetView: 'host' | 'split' = 'host') => {
    if (hostingProgress) return;
    setHostingProgress('Preparing your quiz…');
    setConnectionError(null);
    try {
      const { prepareQuizImages } = await import('./utils/questionImages');
      const images = await prepareQuizImages(quizToHost, (done, total) => setHostingProgress(`Uploading question and cover images: ${done} / ${total}…`));
      const { prepareQuizAudio } = await import('./utils/questionAudio');
      const prepared = await prepareQuizAudio(images, (done, total) => setHostingProgress(`Preparing local question clips: ${done} / ${total}…`));
      if (sendMessage({ type: 'HOST_CREATE_ROOM', quiz: prepared })) setView(targetView);
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : 'The quiz could not be prepared. Please try again.');
    } finally { setHostingProgress(null); }
  };

  const handleJoinWithPin = (pin: string) => {
    setInitialJoinPin(pin.toUpperCase());
    setView('player');
  };

  const handlePlayerJoin = (roomCode: string, nickname: string, avatar: string) => {
    setConnectionError(null);
    sendMessage({
      type: 'PLAYER_JOIN',
      roomCode,
      nickname,
      avatar,
    });
  };

  const handlePlayerSubmitAnswer = (optionIndex: number) => {
    if (!room || !player || !isConnected || !room.currentQuestion) return false;
    return sendMessage({
      type: 'PLAYER_SUBMIT_ANSWER',
      roomCode: room.code,
      playerId: player.id,
      optionIndex,
      clientTimestamp: Date.now(),
      questionId: room.currentQuestion.id,
      questionStartedAt: room.questionStartedAt,
    });
  };

  const handleSaveQuiz = async (newQuiz: Quiz) => {
    if (savingQuiz) return;
    setSavingQuiz(true);
    setSaveError(null);
    const updated = [newQuiz, ...quizzes.filter((q) => q.id !== newQuiz.id)];
    setQuizzes(updated);
    setQuizzesReady(true);
    try {
      const customOnly = updated.filter((q) => q.isCustom);
      await saveCustomQuizzes(customOnly);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'The quiz could not be saved. Please try again.');
      return;
    } finally { setSavingQuiz(false); }
    setEditingQuiz(null);
    setView('home');
  };

  return (
    <div className="quiz-app min-h-screen bg-slate-950 text-slate-100 flex flex-col antialiased selection:bg-indigo-500 selection:text-white">
      <Navbar currentView={view} onNavigate={setView} />
      {hostingProgress && <div role="status" className="px-4 py-2 bg-indigo-500/10 text-indigo-200 text-xs text-center">{hostingProgress}</div>}

      {(!isConnected || connectionError) && (
        <div role="status" className="bg-amber-500/10 border-b border-amber-500/20 text-amber-200 px-4 py-2 text-center text-xs">
          {connectionError || 'Connecting to the game server…'}
        </div>
      )}
      <main className="quiz-main flex-1 w-full pb-16">
        <Suspense fallback={<div role="status" className="p-12 text-center text-slate-400">Loading…</div>}>
        {/* VIEW: HOME OVERVIEW */}
        {view === 'home' && (
          <HomeHero
            quizzes={quizzes}
            onHostQuiz={handleHostQuiz}
            onEditQuiz={quiz => { setEditingQuiz(quiz); setSaveError(null); setView('builder'); }}
            onJoinWithPin={handleJoinWithPin}
            onCreateQuiz={() => {
              setEditingQuiz(null);
              setView('builder');
            }}
          />
        )}

        {/* VIEW: HOST ARENA */}
        {view === 'host' && (
          <div className="w-full">
            {!room ? (
              <div className="max-w-md mx-auto px-4 py-16 text-center flex flex-col items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center text-3xl">
                  ⚡
                </div>
                <h2 className="text-2xl font-bold font-display text-white">Select a Quiz to Host</h2>
                <p className="text-xs text-slate-400">
                  Pick any pre-loaded quiz or your custom quiz to launch a live room with a room PIN code for up to 60 players.
                </p>
                <div className="flex flex-col gap-2.5 w-full mt-4">
                  {!quizzesReady && <p role="status">Loading quizzes…</p>}
                  {quizzes.slice(0, 3).map((q) => (
                    <button
                      key={q.id}
                      onClick={() => handleHostQuiz(q)}
                      className="p-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left flex items-center justify-between transition-colors"
                    >
                      <div>
                        <p className="text-sm font-bold text-white">{q.title}</p>
                        <p className="text-xs text-slate-400">{q.questions.length} Questions</p>
                      </div>
                      <span className="text-xs font-bold text-indigo-400">Launch →</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {room.status === 'LOBBY' && (
                  <HostLobby
                    room={room}
                    hostToken={hostToken}
                    onSetMusicPlaying={(playing) => sendMessage({ type: 'HOST_SET_LOBBY_MUSIC', roomCode: room.code, playing })}
                    onStartGame={() =>
                      sendMessage({ type: 'HOST_START_GAME', roomCode: room.code })
                    }
                    onAddBots={(count) =>
                      sendMessage({ type: 'HOST_ADD_BOTS', roomCode: room.code, count })
                    }
                    onRemoveBots={() =>
                      sendMessage({ type: 'HOST_REMOVE_BOTS', roomCode: room.code })
                    }
                    onKickPlayer={(playerId) =>
                      sendMessage({ type: 'HOST_KICK_PLAYER', roomCode: room.code, playerId })
                    }
                  />
                )}

                {room.status === 'SECTION_INTRO' && <SectionIntro room={room} onBegin={hostToken ? () => sendMessage({ type: 'HOST_BEGIN_SECTION', roomCode: room.code }) : undefined} />}

                {room.status === 'QUESTION' && (
                  <HostQuestion
                    room={room}
                    hostToken={hostToken}
                    localAudio={quizzes.find(quiz => quiz.id === room.quiz.id)?.questions.find(question => question.id === room.currentQuestion?.id)?.audio}
                    onRevealQuestion={() =>
                      sendMessage({ type: 'HOST_REVEAL_QUESTION', roomCode: room.code })
                    }
                  />
                )}

                {room.status === 'REVEAL' && (
                  <HostReveal
                    room={room}
                    onShowLeaderboard={() =>
                      sendMessage({ type: 'HOST_SHOW_LEADERBOARD', roomCode: room.code })
                    }
                  />
                )}

                {room.status === 'LEADERBOARD' && (
                  <HostLeaderboard
                    room={room}
                    onNextQuestion={() =>
                      sendMessage({ type: 'HOST_NEXT_QUESTION', roomCode: room.code })
                    }
                    onShowPodium={() =>
                      sendMessage({ type: 'HOST_SHOW_PODIUM', roomCode: room.code })
                    }
                  />
                )}

                {room.status === 'PODIUM' && (
                  <HostPodium
                    room={room}
                    onRestart={() =>
                      sendMessage({ type: 'HOST_RESTART_GAME', roomCode: room.code })
                    }
                    onNewQuiz={() => {
                      leaveRoom();
                      setView('home');
                    }}
                  />
                )}
              </>
            )}
          </div>
        )}

        {/* VIEW: PLAYER CONTROLLER */}
        {view === 'player' && (
          <div className="w-full">
            {player && room ? (
              <PlayerGame
                room={room}
                player={player}
                onSubmitAnswer={handlePlayerSubmitAnswer}
                onLeave={() => {
                  leaveRoom();
                  setView('home');
                }}
              />
            ) : (
              <PlayerJoin
                initialPin={initialJoinPin}
                onPrepare={() => { void loadPlayerGame().catch(() => {}); }}
                onJoin={handlePlayerJoin}
                error={connectionError}
              />
            )}
          </div>
        )}

        {/* VIEW: QUIZ BUILDER & CREATOR */}
        {view === 'builder' && (
          <QuizEditorModal
            initialQuiz={editingQuiz}
            saveError={saveError}
            saving={savingQuiz}
            onSaveQuiz={handleSaveQuiz}
            onCancel={() => setView('home')}
          />
        )}

        {/* VIEW: DUAL SIMULATOR (Host + Player side by side for instant 1-screen testing) */}
        {view === 'split' && (
          <div className="w-full">
            {!room ? (
              <div className="max-w-md mx-auto px-4 py-16 text-center flex flex-col items-center gap-4">
                <h2 className="text-2xl font-bold font-display text-white">
                  Launch Dual Simulator
                </h2>
                <p className="text-xs text-slate-400">
                  Dual simulator opens the Host Arena and a Player Controller in a split screen. Pick a quiz to start:
                </p>
                <button
                  disabled={!quizzesReady || !quizzes.length}
                  onClick={() => handleHostQuiz(quizzes[0], 'split')}
                  className="px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-sm text-white shadow-lg shadow-indigo-600/30 transition-all"
                >
                  Start Simulator with &quot;{quizzes[0]?.title}&quot;
                </button>
              </div>
            ) : (
              <DualSimulator
                room={room}
                hostToken={hostToken}
                onSetMusicPlaying={(playing) => sendMessage({ type: 'HOST_SET_LOBBY_MUSIC', roomCode: room.code, playing })}
                player={player}
                localAudio={quizzes.find(quiz => quiz.id === room.quiz.id)?.questions.find(question => question.id === room.currentQuestion?.id)?.audio}
                onBeginSection={() => sendMessage({ type: 'HOST_BEGIN_SECTION', roomCode: room.code })}
                onStartGame={() =>
                  sendMessage({ type: 'HOST_START_GAME', roomCode: room.code })
                }
                onAddBots={(count) =>
                  sendMessage({ type: 'HOST_ADD_BOTS', roomCode: room.code, count })
                }
                onRemoveBots={() =>
                  sendMessage({ type: 'HOST_REMOVE_BOTS', roomCode: room.code })
                }
                onKickPlayer={(playerId) =>
                  sendMessage({ type: 'HOST_KICK_PLAYER', roomCode: room.code, playerId })
                }
                onRevealQuestion={() =>
                  sendMessage({ type: 'HOST_REVEAL_QUESTION', roomCode: room.code })
                }
                onShowLeaderboard={() =>
                  sendMessage({ type: 'HOST_SHOW_LEADERBOARD', roomCode: room.code })
                }
                onNextQuestion={() =>
                  sendMessage({ type: 'HOST_NEXT_QUESTION', roomCode: room.code })
                }
                onShowPodium={() =>
                  sendMessage({ type: 'HOST_SHOW_PODIUM', roomCode: room.code })
                }
                onRestart={() =>
                  sendMessage({ type: 'HOST_RESTART_GAME', roomCode: room.code })
                }
                onNewQuiz={() => {
                  leaveRoom();
                  setView('home');
                }}
                onPlayerJoin={handlePlayerJoin}
                onSubmitAnswer={handlePlayerSubmitAnswer}
                onPlayerLeave={leaveRoom}
              />
            )}
          </div>
        )}
        </Suspense>
      </main>
    </div>
  );
}
