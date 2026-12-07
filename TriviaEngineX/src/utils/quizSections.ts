import type { Quiz, QuizSection, Question } from '../types/quiz';

export const bonusPoints = (value: number) => Math.min(10000, Math.max(5000, Number.isFinite(value) ? Math.round(value) : 7500));

export function editableQuiz(quiz?: Quiz | null): Quiz {
  const sections: QuizSection[] = quiz?.sections?.length ? quiz.sections.map(section => ({ ...section })) : [{ id: 'section-1', name: 'Section 1', defaultPoints: 1000 }];
  const known = new Set(sections.map(section => section.id));
  return {
    id: quiz?.id ?? `custom_${crypto.randomUUID()}`, title: quiz?.title ?? "Xeno's Custom Quiz",
    description: quiz?.description ?? '', category: quiz?.category ?? 'General Knowledge',
    createdAt: quiz?.createdAt ?? Date.now(), isCustom: true, sections,
    questions: (quiz?.questions ?? []).map(question => ({ ...question, options: [...question.options], sectionId: known.has(question.sectionId ?? '') ? question.sectionId : sections[0].id })),
  };
}

export function orderQuiz(quiz: Quiz): Quiz {
  if (!quiz.sections?.length) return quiz;
  return { ...quiz, questions: quiz.sections.flatMap(section => quiz.questions.filter(question => question.sectionId === section.id).map(question => ({
    ...question, isBonus: Boolean(section.isBonus || question.isBonus),
    points: section.isBonus || question.isBonus ? bonusPoints(question.points) : question.points,
  }))) };
}

export function newQuestion(section: QuizSection, category: string, id = crypto.randomUUID()): Question {
  return { id: `q_${id}`, sectionId: section.id, text: '', options: ['', '', '', ''], correctOptionIndex: 0,
    timeLimit: 15, points: section.isBonus ? bonusPoints(section.defaultPoints ?? 7500) : section.defaultPoints ?? 1000,
    category, isBonus: Boolean(section.isBonus) };
}

const truthy = (value: unknown) => /^(true|yes|1|bonus|bonus round)$/i.test(String(value ?? '').trim());
function cell(row: Record<string, unknown>, names: string[], fallback: unknown = ''): unknown {
  for (const name of names) if (row[name] !== undefined && row[name] !== '') return row[name];
  return fallback;
}

// Pure append operation: existing questions and media remain intact, including
// during successive imports. The batch ID makes question IDs collision-free.
export function appendQuestionRows(quiz: Quiz, rows: Record<string, unknown>[], selectedSectionId: string, batchId: string): { quiz: Quiz; added: number } {
  const sections = (quiz.sections ?? []).map(section => ({ ...section }));
  const fallback = sections.find(section => section.id === selectedSectionId) ?? sections[0];
  if (!fallback) throw new Error('Add a section before importing questions.');
  const added: Question[] = [];
  for (const row of rows) {
    const questionColumns = ['Question', 'Question Text', 'Prompt', 'text', 'question'];
    const text = String(cell(row, questionColumns, questionColumns.some(column => column in row) || 'Section' in row ? '' : Object.values(row)[0] ?? '')).trim();
    if (!text) continue;
    const sectionName = String(cell(row, ['Section', 'Section Name', 'Round'])).trim();
    let section = sectionName ? sections.find(item => item.name.toLowerCase() === sectionName.toLowerCase()) : fallback;
    if (!section) { section = { id: `section_${batchId}_${sections.length}`, name: sectionName.slice(0, 100), defaultPoints: 1000 }; sections.push(section); }
    if (truthy(cell(row, ['Bonus', 'Bonus Round', 'Round Type']))) { section.isBonus = true; section.defaultPoints = 7500; }
    const cover = String(cell(row, ['Section Cover URL', 'Section Cover', 'Cover Image URL'])).trim();
    if (cover) section.coverImageUrl = cover;
    const options = ['A','B','C','D'].map((letter, index) => String(cell(row, [`Option ${index + 1}`, `Option${index + 1}`, `Choice ${index + 1}`, letter, `Option ${letter}`], `Option ${index + 1}`)));
    const answer = cell(row, ['Correct Option', 'Correct', 'Correct Answer', 'Answer'], '');
    const label = String(answer).trim();
    const letter = ['A','B','C','D'].indexOf(label.toUpperCase());
    const number = Number(label);
    const option = options.findIndex(value => value.trim().toLowerCase() === label.toLowerCase());
    const correct = !label ? -1 : letter >= 0 ? letter : /^[1-4]$/.test(label) ? number - 1 : option;
    const importIssue = correct < 0 ? `${row.__sheet ?? 'Spreadsheet'}, row ${row.__row ?? rows.indexOf(row) + 2}: ${label || '(missing answer key)'}` : undefined;
    const points = Number(cell(row, ['Points', 'Score', 'Max Points'], section.isBonus ? section.defaultPoints ?? 7500 : section.defaultPoints ?? 1000));
    const time = Number(cell(row, ['Time Limit', 'Time (sec)', 'Timer', 'Seconds'], 15));
    const audioUrl = String(cell(row, ['Audio URL', 'Music URL'])).trim();
    const start = Math.max(0, Number(cell(row, ['Audio Start'], 0)) || 0);
    const end = Number(cell(row, ['Audio End'], 0));
    added.push({ id: `q_${batchId}_${added.length}`, text, options, correctOptionIndex: correct, importIssue,
      sectionId: section.id, isBonus: Boolean(section.isBonus), points: section.isBonus ? bonusPoints(points) : Math.max(0, Math.min(100000, Number.isFinite(points) ? Math.round(points) : 1000)),
      timeLimit: Math.min(600, Math.max(1, Number.isFinite(time) ? time : 15)), category: String(cell(row, ['Category', 'Topic'], quiz.category)),
      explanation: String(cell(row, ['Explanation', 'Trivia', 'Fun Fact'])), imageUrl: String(cell(row, ['Image', 'Image URL', 'ImageUrl', 'Graphic'])) || undefined,
      audio: audioUrl ? { url: audioUrl, name: String(cell(row, ['Audio Name'], 'Question audio')), startSeconds: start, endSeconds: end > start ? end : undefined, loop: truthy(cell(row, ['Audio Loop'], true)) } : undefined,
    });
  }
  // A section marked as bonus by an import also applies to its earlier questions.
  const questions = [...quiz.questions, ...added].map(question => sections.find(section => section.id === question.sectionId)?.isBonus ? { ...question, isBonus: true, points: bonusPoints(question.points) } : question);
  return { quiz: { ...quiz, sections, questions }, added: added.length };
}

export function validateEditorQuiz(quiz: Quiz): string | null {
  if (!quiz.title.trim()) return 'Give your quiz a title.';
  if (!quiz.questions.length) return 'Add or import at least one question.';
  if (quiz.questions.length > 2000) return 'A quiz can contain up to 2,000 questions.';
  if (quiz.sections?.some(section => !section.name.trim())) return 'Give every section a name.';
  for (const [index, question] of orderQuiz(quiz).questions.entries()) {
    if (question.correctOptionIndex < 0 || question.correctOptionIndex >= question.options.length || !Number.isInteger(question.correctOptionIndex)) return `Resolve the answer key for question ${index + 1}: ${question.importIssue ?? 'invalid key'}.`;
    if (!question.text.trim() || question.options.some(option => !option.trim())) return `Complete the question and all answer options for question ${index + 1}.`;
    if (question.audio && (!Number.isFinite(question.audio.startSeconds) || question.audio.startSeconds < 0 || (question.audio.endSeconds !== undefined && (!Number.isFinite(question.audio.endSeconds) || question.audio.endSeconds <= question.audio.startSeconds)))) return `The audio end must be after its start for question ${index + 1}.`;
  }
  return null;
}
