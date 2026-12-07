import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowDown, ArrowUp, Plus, Trash2, Upload, Save } from 'lucide-react';
import type { Quiz, Question, QuizSection } from '../../types/quiz';
import { editableQuiz, newQuestion, appendQuestionRows, orderQuiz, bonusPoints, validateEditorQuiz } from '../../utils/quizSections';
import { QuestionAudioEditor } from './QuestionAudioEditor';

interface Props { initialQuiz?: Quiz | null; saveError?: string | null; saving?: boolean; onSaveQuiz: (quiz: Quiz) => void; onCancel: () => void }
const field = 'w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500';
const button = 'px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold disabled:opacity-40';

export function QuizEditorModal({ initialQuiz, saveError, saving, onSaveQuiz, onCancel }: Props) {
  const [draft, setDraft] = useState(() => editableQuiz(initialQuiz));
  const [selectedSection, setSelectedSection] = useState(draft.sections![0].id);
  const [selectedQuestion, setSelectedQuestion] = useState<string | null>(draft.questions[0]?.id ?? null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(0);
  const [addCount, setAddCount] = useState(1);
  const [page, setPage] = useState(0);
  const draftRef = useRef(draft); draftRef.current = draft;
  const section = draft.sections!.find(item => item.id === selectedSection) ?? draft.sections![0];
  const questions = useMemo(() => draft.questions.filter(question => question.sectionId === section.id), [draft.questions, section.id]);
  const current = questions.find(question => question.id === selectedQuestion) ?? questions[0];
  const currentNumber = current ? questions.indexOf(current) + 1 : 0;
  const counts = useMemo(() => { const result = new Map<string, number>(); for (const question of draft.questions) result.set(question.sectionId!, (result.get(question.sectionId!) ?? 0) + 1); return result; }, [draft.questions]);
  const pageNumber = Math.min(page, Math.max(0, Math.ceil(questions.length / 50) - 1));
  const visibleQuestions = questions.slice(pageNumber * 50, pageNumber * 50 + 50);
  const patchQuestion = (updates: Partial<Question>, id = current?.id) => setDraft(previous => ({ ...previous, questions: previous.questions.map(question => question.id === id ? { ...question, ...updates } : question) }));

  const patchSection = (updates: Partial<QuizSection>) => {
    setDraft(previous => ({ ...previous, sections: previous.sections!.map(item => item.id === section.id ? { ...item, ...updates } : item),
      questions: previous.questions.map(question => {
        if (question.sectionId !== section.id || (updates.isBonus === undefined && updates.defaultPoints === undefined)) return question;
        const bonus = updates.isBonus ?? section.isBonus;
        const points = updates.defaultPoints ?? (bonus ? 7500 : 1000);
        return { ...question, isBonus: Boolean(bonus), points: bonus ? bonusPoints(points) : points };
      }) }));
  };
  const chooseSection = (id: string) => { setSelectedSection(id); setSelectedQuestion(null); setPage(0); };
  const addSection = (bonus = false) => {
    if (draft.sections!.length >= 200) { setError('A quiz supports up to 200 sections.'); return; }
    const item: QuizSection = { id: `section_${crypto.randomUUID()}`, name: bonus ? `Bonus Round${draft.sections!.some(item => item.isBonus) ? ` ${draft.sections!.filter(item => item.isBonus).length + 1}` : ''}` : `Section ${draft.sections!.length + 1}`, isBonus: bonus, defaultPoints: bonus ? 7500 : 1000 };
    setDraft(previous => ({ ...previous, sections: [...previous.sections!, item] })); chooseSection(item.id);
  };
  const addQuestions = () => {
    const count = Math.min(50, Math.max(1, Math.floor(addCount || 1)));
    if (draft.questions.length + count > 2000) { setError('A quiz supports up to 2,000 questions.'); return; }
    const added = Array.from({ length: count }, () => newQuestion(section, draft.category));
    setDraft(previous => ({ ...previous, questions: [...previous.questions, ...added] }));
    setSelectedQuestion(added[0].id); setPage(Math.floor(questions.length / 50)); setError(null);
  };
  const removeSection = () => {
    if (draft.sections!.length < 2) return;
    const target = draft.sections!.find(item => item.id !== section.id)!;
    setDraft(previous => ({ ...previous, sections: previous.sections!.filter(item => item.id !== section.id), questions: previous.questions.map(question => question.sectionId === section.id ? { ...question, sectionId: target.id, isBonus: Boolean(target.isBonus), points: target.isBonus ? bonusPoints(target.defaultPoints ?? 7500) : 1000 } : question) }));
    chooseSection(target.id); setMessage(`Section removed. Its questions were moved to ${target.name}.`);
  };
  const moveSection = (direction: number) => {
    const index = draft.sections!.indexOf(section), next = index + direction;
    if (next < 0 || next >= draft.sections!.length) return;
    setDraft(previous => { const sections = [...previous.sections!]; [sections[index], sections[next]] = [sections[next], sections[index]]; return { ...previous, sections }; });
  };
  const moveQuestion = (direction: number) => {
    if (!current) return;
    const target = questions[questions.indexOf(current) + direction];
    if (!target) return;
    setDraft(previous => { const all = [...previous.questions]; const a = all.findIndex(question => question.id === current.id), b = all.findIndex(question => question.id === target.id); [all[a], all[b]] = [all[b], all[a]]; return { ...previous, questions: all }; });
  };
  const attachImage = async (file: File, kind: 'cover' | 'question') => {
    const sectionId = section.id, questionId = current?.id;
    setMediaBusy(count => count + 1); setError(null);
    try {
      const { resizeQuestionImage } = await import('../../utils/questionImages');
      const url = await resizeQuestionImage(file, kind === 'cover' ? 960 : 1280, kind === 'cover' ? 0.72 : 0.8, kind !== 'cover');
      if (kind === 'cover') setDraft(previous => ({ ...previous, sections: previous.sections!.map(item => item.id === sectionId ? { ...item, coverImageUrl: url } : item) }));
      else patchQuestion({ imageUrl: url }, questionId);
      setMessage(kind === 'cover' ? 'Section cover added.' : 'Question image added.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'This image could not be opened.'); }
    finally { setMediaBusy(count => count - 1); }
  };
  const importFiles = async (files: File[]) => {
    if (!files.length || busy) return;
    const target = section.id, batchId = crypto.randomUUID();
    setBusy(true); setError(null); setMessage('Reading spreadsheets… Existing questions will be kept.');
    try {
      const { importSpreadsheets } = await import('../../utils/spreadsheetWorker');
      const rows = await importSpreadsheets(files);
      if (draftRef.current.questions.length + rows.length > 2000) throw new Error('This import would exceed 2,000 questions. Choose fewer rows.');
      setDraft(previous => appendQuestionRows(previous, rows, target, batchId).quiz);
      setMessage(`Appended ${rows.length} question rows from ${files.length} file${files.length === 1 ? '' : 's'}. Previous questions were kept.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'This spreadsheet could not be opened.'); setMessage(null); }
    finally { setBusy(false); }
  };
  const downloadTemplate = async () => { setBusy(true); setError(null); try { const { downloadSpreadsheetTemplate } = await import('../../utils/spreadsheetWorker'); await downloadSpreadsheetTemplate(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'The template could not be downloaded.'); } finally { setBusy(false); } };
  const save = () => {
    const prepared = orderQuiz(draft); const validation = validateEditorQuiz(prepared);
    if (validation) { setError(validation); return; }
    setError(null); onSaveQuiz({ ...prepared, title: prepared.title.trim(), sections: prepared.sections?.map(item => ({ ...item, name: item.name.trim() })) });
  };

  return <div className="quiz-editor max-w-6xl mx-auto px-4 py-8 flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-2xl p-5">
      <div className="flex gap-3 items-center"><button type="button" className={button} aria-label="Back to quiz collection" onClick={onCancel}><ArrowLeft size={20} /></button><div><h1 className="text-xl font-black font-display">Quiz Studio & Editor</h1><p className="text-xs text-slate-400">Sections, bonus rounds and music questions.</p></div></div>
      <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={async () => {setBusy(true);try {const {exportQuizPack}=await import('../../utils/quizPack'); await exportQuizPack(draft);}catch(e){setError(e instanceof Error?e.message:'Export failed');}finally{setBusy(false);}}}>Export quiz pack</button><label className={`${button} cursor-pointer`}>Import quiz pack<input type="file" className="sr-only" accept=".json" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;setBusy(true);try{const {importQuizPack}=await import('../../utils/quizPack');const quiz=editableQuiz(await importQuizPack(file));setDraft(quiz);setSelectedSection(quiz.sections![0].id);setSelectedQuestion(quiz.questions[0]?.id??null);setPage(0);setMessage('Quiz pack loaded; save to add it to your library.');}catch(e){setError(e instanceof Error?e.message:'Import failed');}finally{setBusy(false);}}}/></label><button type="button" className={button} disabled={busy} onClick={downloadTemplate}>Excel template</button><label className={`${button} cursor-pointer flex items-center gap-2`}><Upload size={14} />{busy ? 'Reading…' : 'Import & append'}<input className="sr-only" type="file" aria-label="Import questions" multiple accept=".xlsx,.xls,.csv" disabled={busy} onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void importFiles(files); }} /></label><button type="button" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-lg font-bold text-xs flex gap-2 items-center disabled:opacity-40" disabled={saving || busy || mediaBusy > 0} onClick={save}><Save size={15} />{saving ? 'Saving…' : 'Save & Use Quiz'}</button></div>
    </div>
    {(error || saveError) && <p role="alert" className="p-3 rounded-xl bg-rose-500/10 text-rose-300 border border-rose-500/30 text-sm">{error || saveError}</p>}
    {draft.questions.some(q => q.correctOptionIndex < 0) && <section className="p-4 bg-amber-950 border border-amber-500 rounded-xl space-y-2"><h2 className="font-bold">Resolve imported answer keys before saving</h2>{draft.questions.filter(q => q.correctOptionIndex < 0).map(q => <div key={q.id}><p>{q.importIssue} · {q.text}</p><select className={field} value={-1} onChange={e => patchQuestion({correctOptionIndex: Number(e.target.value), importIssue: undefined}, q.id)}><option value={-1}>Choose correct answer</option>{q.options.map((o,i) => <option key={i} value={i}>{o}</option>)}</select></div>)}</section>}
    {message && <p role="status" className="p-3 rounded-xl bg-indigo-500/10 text-indigo-200 text-xs">{message}</p>}
    <div className="grid sm:grid-cols-3 gap-4 bg-slate-900 border border-slate-800 rounded-2xl p-5"><label className="text-xs text-slate-300" htmlFor="quiz-title">Quiz title<input id="quiz-title" className={`${field} mt-1`} value={draft.title} onChange={event => setDraft(previous => ({ ...previous, title: event.target.value }))} /></label><label className="text-xs text-slate-300" htmlFor="quiz-category">Category<input id="quiz-category" className={`${field} mt-1`} value={draft.category} onChange={event => setDraft(previous => ({ ...previous, category: event.target.value }))} /></label><label className="text-xs text-slate-300" htmlFor="quiz-description">Description<input id="quiz-description" className={`${field} mt-1`} value={draft.description} onChange={event => setDraft(previous => ({ ...previous, description: event.target.value }))} /></label></div>
    <section className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-4" aria-label="Quiz sections">
      <div className="flex flex-wrap justify-between gap-3 items-center"><h2 className="font-bold text-sm">Sections · {draft.questions.length} questions total</h2><div className="flex gap-2"><button type="button" className={button} onClick={() => addSection()}><Plus size={13} className="inline mr-1" />Add section</button><button type="button" className={`${button} text-amber-300`} onClick={() => addSection(true)}>Add bonus round</button></div></div>
      <div className="flex flex-wrap gap-2">{draft.sections!.map((item, index) => <button type="button" key={item.id} aria-pressed={item.id === section.id} className={`${button} border ${item.id === section.id ? 'border-indigo-500 bg-indigo-600/20 text-white' : 'border-slate-800'}`} onClick={() => chooseSection(item.id)}>{index + 1}. {item.name || 'Unnamed section'} <span className="text-slate-400">({counts.get(item.id) ?? 0})</span>{item.isBonus ? ' · BONUS' : ''}</button>)}</div>
      <div className="grid md:grid-cols-2 gap-4 border-t border-slate-800 pt-4"><div className="flex flex-col gap-3"><label className="text-xs text-slate-300" htmlFor="section-name">Section name<input id="section-name" maxLength={100} className={`${field} mt-1`} value={section.name} onChange={event => patchSection({ name: event.target.value })} /></label><div className="grid grid-cols-2 gap-3"><label className="text-xs text-slate-300">Round type<select aria-label="Round type" className={`${field} mt-1`} value={section.isBonus ? 'bonus' : 'standard'} onChange={event => patchSection({ isBonus: event.target.value === 'bonus', defaultPoints: event.target.value === 'bonus' ? 7500 : 1000 })}><option value="standard">Standard section</option><option value="bonus">Bonus round</option></select></label><label className="text-xs text-slate-300">{section.isBonus ? 'Bonus max points' : 'Default max points'}<input aria-label="Section default points" className={`${field} mt-1`} type="number" min={section.isBonus ? 5000 : 0} max={section.isBonus ? 10000 : 100000} step={section.isBonus ? 500 : 100} value={section.defaultPoints ?? (section.isBonus ? 7500 : 1000)} onChange={event => patchSection({ defaultPoints: Math.min(100000, Math.max(0, Number(event.target.value))) })} onBlur={event => { if (section.isBonus) patchSection({ defaultPoints: bonusPoints(Number(event.target.value)) }); }} /></label></div><p className="text-[11px] text-slate-500">Changing the default updates this section's questions. Bonus maximums range from 5,000 to 10,000 points and include streak bonuses.</p><div className="flex flex-wrap gap-2"><button className={button} type="button" aria-label="Move section up" disabled={draft.sections!.indexOf(section) === 0} onClick={() => moveSection(-1)}><ArrowUp size={14} /></button><button className={button} type="button" aria-label="Move section down" disabled={draft.sections!.indexOf(section) === draft.sections!.length - 1} onClick={() => moveSection(1)}><ArrowDown size={14} /></button><button className={button} type="button" disabled={draft.sections!.length < 2} onClick={removeSection}>Remove section · keep questions</button></div></div>
        <div className="flex flex-col gap-3"><span className="text-xs text-slate-300">Section cover</span>{section.coverImageUrl && <div className="relative"><img className="h-36 w-full object-contain bg-slate-950 rounded-xl" src={section.coverImageUrl} decoding="async" alt={`${section.name} cover preview`} /><button type="button" className={`${button} absolute top-2 right-2`} onClick={() => patchSection({ coverImageUrl: undefined })}>Remove</button></div>}<label className={`${button} cursor-pointer text-center`}>Upload cover image<input className="sr-only" aria-label="Upload section cover" type="file" accept="image/*" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void attachImage(file, 'cover'); }} /></label><input className={field} aria-label="Section cover URL" placeholder="Or paste a cover image URL" value={section.coverImageUrl?.startsWith('data:') ? '' : section.coverImageUrl ?? ''} onChange={event => patchSection({ coverImageUrl: event.target.value || undefined })} /><p className="text-[11px] text-slate-500">Shown before this section begins. Uploaded covers are resized to 960 px.</p></div></div>
    </section>
    <div className="grid md:grid-cols-12 gap-5 items-start"><aside className="md:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3" aria-label="Section questions"><h2 className="text-sm font-bold">{section.name} · {questions.length} questions</h2><div className="flex gap-2"><input aria-label="Number of questions to add" className={`${field} max-w-20`} type="number" min="1" max="50" value={addCount} onChange={event => setAddCount(Number(event.target.value))} /><button type="button" className={`${button} flex-1 bg-indigo-600 text-white`} onClick={addQuestions}>Add questions</button></div><p className="text-[11px] text-slate-500">Imports append here unless the file includes a Section column.</p><div className="flex flex-col gap-2 max-h-[480px] overflow-y-auto">{visibleQuestions.map((question, index) => <div key={question.id} className={`flex min-w-0 rounded-xl border ${question.id === current?.id ? 'bg-indigo-600/20 border-indigo-500' : 'border-slate-800 bg-slate-950/60'}`}><button type="button" className="min-w-0 flex-1 text-left p-3" onClick={() => setSelectedQuestion(question.id)}><span className="block text-[11px] text-slate-400">Q{pageNumber * 50 + index + 1} · {question.timeLimit}s · {question.points.toLocaleString()} pts{question.audio ? ' · Audio' : ''}</span><strong className="block truncate text-xs mt-1">{question.text || 'New question'}</strong></button><button type="button" aria-label={`Delete question ${pageNumber * 50 + index + 1}`} className="p-2 text-slate-500 hover:text-rose-300" onClick={() => { setDraft(previous => ({ ...previous, questions: previous.questions.filter(item => item.id !== question.id) })); if (selectedQuestion === question.id) setSelectedQuestion(null); }}><Trash2 size={15} /></button></div>)}</div>{questions.length > 50 && <div className="flex justify-between items-center gap-2 text-xs"><button className={button} type="button" disabled={pageNumber === 0} onClick={() => setPage(pageNumber - 1)}>Previous</button><span>{pageNumber + 1} / {Math.ceil(questions.length / 50)}</span><button className={button} type="button" disabled={(pageNumber + 1) * 50 >= questions.length} onClick={() => setPage(pageNumber + 1)}>Next</button></div>}</aside>
      <section className="md:col-span-8 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col gap-5" aria-label="Question editor">{current ? <><div className="flex justify-between items-center gap-3"><h2 className="font-bold">Question {currentNumber} of {questions.length}</h2><div className="flex gap-2"><button className={button} type="button" aria-label="Move question up" disabled={currentNumber === 1} onClick={() => moveQuestion(-1)}><ArrowUp size={14} /></button><button className={button} type="button" aria-label="Move question down" disabled={currentNumber === questions.length} onClick={() => moveQuestion(1)}><ArrowDown size={14} /></button></div></div><label className="text-xs text-slate-300">Question<textarea aria-label="Question text" className={`${field} mt-1 min-h-24`} value={current.text} placeholder="Write your question…" onChange={event => patchQuestion({ text: event.target.value })} /></label>
        <div className="grid sm:grid-cols-3 gap-3"><label className="text-xs text-slate-300">Section<select aria-label="Question section" className={`${field} mt-1`} value={current.sectionId} onChange={event => { const target = draft.sections!.find(item => item.id === event.target.value)!; patchQuestion({ sectionId: target.id, isBonus: Boolean(target.isBonus), points: target.isBonus ? bonusPoints(target.defaultPoints ?? 7500) : target.defaultPoints ?? 1000 }); setSelectedSection(target.id); setPage(0); }}>{draft.sections!.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label className="text-xs text-slate-300">Time (seconds)<input aria-label="Question time limit" className={`${field} mt-1`} type="number" min="1" max="600" value={current.timeLimit} onChange={event => patchQuestion({ timeLimit: Math.min(600, Math.max(1, Number(event.target.value))) })} /></label><label className="text-xs text-slate-300">Maximum points<input aria-label="Question maximum points" className={`${field} mt-1`} type="number" min={section.isBonus ? 5000 : 0} max={section.isBonus ? 10000 : 100000} step="100" value={current.points} onChange={event => patchQuestion({ points: Math.min(100000, Math.max(0, Number(event.target.value))) })} onBlur={event => { if (section.isBonus) patchQuestion({ points: bonusPoints(Number(event.target.value)) }); }} /></label></div>
        <fieldset className="flex flex-col gap-2"><legend className="text-xs text-slate-300 mb-2">Answer choices · select the correct answer</legend>{current.options.map((option, index) => <label key={index} className={`flex items-center gap-3 border rounded-xl p-3 ${current.correctOptionIndex === index ? 'border-emerald-500/60 bg-emerald-950/30' : 'border-slate-800 bg-slate-950'}`}><input type="radio" name="correct-answer" aria-label={`Correct answer ${index + 1}`} checked={current.correctOptionIndex === index} onChange={() => patchQuestion({ correctOptionIndex: index })} /><input className="bg-transparent min-w-0 flex-1 text-sm text-white outline-none" aria-label={`Answer option ${index + 1}`} value={option} placeholder={`Option ${index + 1}`} onChange={event => patchQuestion({ options: current.options.map((value, position) => position === index ? event.target.value : value) })} /></label>)}</fieldset>
        <div className="flex flex-col gap-3"><div className="flex justify-between gap-3 items-center"><h3 className="text-sm font-bold">Question image</h3><label className={`${button} cursor-pointer`}>Upload image<input className="sr-only" aria-label="Upload question image" type="file" accept="image/*" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void attachImage(file, 'question'); }} /></label></div>{current.imageUrl && <><img className="w-full max-h-48 object-contain rounded-xl bg-slate-950" src={current.imageUrl} alt="Question preview" decoding="async" /><button type="button" className="text-xs text-rose-300 self-end" onClick={() => patchQuestion({ imageUrl: undefined })}>Remove image</button></>}<input className={field} aria-label="Question image URL" placeholder="Or paste an image URL" value={current.imageUrl?.startsWith('data:') ? '' : current.imageUrl ?? ''} onChange={event => patchQuestion({ imageUrl: event.target.value || undefined })} /></div>
        <QuestionAudioEditor key={current.id} audio={current.audio} onChange={audio => patchQuestion({ audio })} onError={setError} />
        <label className="text-xs text-slate-300">Trivia fact / explanation<input aria-label="Question explanation" className={`${field} mt-1`} value={current.explanation ?? ''} onChange={event => patchQuestion({ explanation: event.target.value })} /></label></> : <div className="p-8 text-center flex flex-col gap-3"><h2 className="font-bold">This section is ready for questions.</h2><p className="text-sm text-slate-400">Add questions on the left or import a spreadsheet. Further imports keep everything already added.</p><button className={`${button} self-center bg-indigo-600`} type="button" onClick={addQuestions}>Add your first question</button></div>}</section>
    </div>
  </div>;
}
