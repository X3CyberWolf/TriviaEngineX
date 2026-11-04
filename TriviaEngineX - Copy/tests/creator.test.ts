import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as XLSX from 'xlsx';
import { editableQuiz, appendQuestionRows, orderQuiz, newQuestion, validateEditorQuiz } from '../src/utils/quizSections.js';
import { readSpreadsheet, spreadsheetTemplate } from '../src/utils/spreadsheetData.js';
import { attachedQuestionAudio, prepareQuizAudio } from '../src/utils/questionAudio.js';
import { QuizEditorModal } from '../src/components/QuizBuilder/QuizEditorModal.js';
import { saveCustomQuizzes } from '../src/data/customQuizStorage.js';
import { validQuiz } from '../src/server/validateQuiz.js';
import { QuestionAudioPlayer } from '../src/components/QuestionAudioPlayer.js';
import { isLowResourceDevice } from '../src/utils/devicePreferences.js';

const rows = (count: number, section?: string) => Array.from({ length: count }, (_, index) => ({ Question: `Question ${index}`, 'Option 1':'A', 'Option 2':'B', 'Option 3':'C', 'Option 4':'D', 'Correct Option':2, ...(section ? { Section: section } : {}) }));

test('lite mode activates for 1–2 GB devices, slow connections and data-saving preferences', () => {
  assert.equal(isLowResourceDevice({ deviceMemory:1, hardwareConcurrency:8 }), true);
  assert.equal(isLowResourceDevice({ deviceMemory:2, hardwareConcurrency:4 }), true);
  assert.equal(isLowResourceDevice({ deviceMemory:8, connection:{ effectiveType:'3g' } }), true);
  assert.equal(isLowResourceDevice({ connection:{ saveData:true } }), true);
  assert.equal(isLowResourceDevice({ deviceMemory:8, hardwareConcurrency:8, connection:{ effectiveType:'4g' } }), false);
});

test('successive imports append to named sections without removing earlier questions or media', () => {
  const original = editableQuiz();
  const first = appendQuestionRows(original, rows(10), original.sections![0].id, 'first').quiz;
  const clip = { name:'Original clip.mp3', url:'https://example.com/clip.mp3', startSeconds:0, loop:true };
  first.questions[0].audio = clip;
  const second = appendQuestionRows(first, rows(10, 'DC'), first.sections![0].id, 'second').quiz;
  const third = appendQuestionRows(second, rows(10), first.sections![0].id, 'third').quiz;
  assert.equal(original.questions.length, 0);
  assert.equal(first.questions.length, 10);
  assert.equal(third.questions.length, 30);
  assert.equal(third.questions[0].audio, clip);
  assert.deepEqual(third.questions.slice(0,10).map(question => question.id), first.questions.map(question => question.id));
  assert.equal(new Set(third.questions.map(question => question.id)).size, 30);
  assert.equal(third.sections!.length, 2);
  assert.equal(third.questions.filter(question => question.sectionId === third.sections![0].id).length, 20);
  assert.equal(third.questions.filter(question => question.sectionId === third.sections![1].id).length, 10);
  assert.equal(validQuiz(orderQuiz(third)), true);
});

test('bonus imports and section order retain valid 5,000–10,000 point allocation', () => {
  const draft = editableQuiz();
  const imported = appendQuestionRows(draft, [
    { ...rows(1, 'Finale')[0], 'Round Type':'Bonus', Points:15000, 'Section Cover URL':'https://example.com/cover.webp' },
    { ...rows(1, 'Finale')[0], 'Round Type':'Bonus', Points:1000 },
  ], draft.sections![0].id, 'bonus').quiz;
  const bonus = imported.sections!.find(section => section.name === 'Finale')!;
  assert.ok(bonus.isBonus);
  assert.equal(bonus.coverImageUrl, 'https://example.com/cover.webp');
  assert.deepEqual(imported.questions.map(question => question.points), [10000,5000]);
  assert.equal(newQuestion(bonus, 'Test').points, 7500);
  assert.equal(validateEditorQuiz(imported), null);
  assert.equal(validQuiz(imported), true);
  assert.equal(validQuiz({ ...imported, questions: [{ ...imported.questions[0], points:10001 }] }), false);
  const changed = { ...imported, sections: [...imported.sections!].reverse() };
  assert.deepEqual(orderQuiz(changed).questions.map(question => question.id), imported.questions.map(question => question.id));
  const blank = appendQuestionRows(draft, [{ Section:'Empty', Question:'' }], draft.sections![0].id, 'blank');
  assert.equal(blank.added, 0);
});

test('spreadsheet reader imports all worksheets and the template preserves sections/audio fields', () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows(10, 'Marvel')), 'Marvel');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows(10, 'DC')), 'DC');
  const bytes: ArrayBuffer = XLSX.write(workbook, { type:'array', bookType:'xlsx' });
  const imported = readSpreadsheet(bytes);
  assert.equal(imported.length, 20);
  assert.equal(imported[10].Section, 'DC');
  const template = readSpreadsheet(spreadsheetTemplate());
  assert.equal(template[1]['Round Type'], 'Bonus');
  assert.equal(template[1].Points, 7500);
  assert.ok('Audio Start' in template[0]);
  assert.ok('Section Cover URL' in template[0]);
});

test('creator paginates long question lists and renders the current editor only', () => {
  const draft = appendQuestionRows(editableQuiz(), rows(500), 'section-1', 'long').quiz;
  const html = renderToStaticMarkup(createElement(QuizEditorModal, { initialQuiz:draft, onCancel:() => {}, onSaveQuiz:() => {} }));
  assert.equal((html.match(/aria-label="Delete question /g) ?? []).length, 50);
  assert.equal((html.match(/aria-label="Question text"/g) ?? []).length, 1);
  assert.ok(!html.includes('Question 499'));
  assert.ok(!html.includes('data:audio'));
  assert.match(html, /Add bonus round/);
  assert.match(html, /Import &amp; append/);
});

test('audio attachments stay as Blobs and storage failure never silently discards them', async () => {
  const file = new File([new Uint8Array(16)], 'clip.mp3', { type:'audio/mpeg' });
  const audio = attachedQuestionAudio(file);
  assert.equal(audio.file, file);
  assert.equal(audio.url, '');
  const draft = appendQuestionRows(editableQuiz(), rows(1), 'section-1', 'audio').quiz;
  draft.questions[0].audio = audio;
  const prepared = await prepareQuizAudio(draft, () => {});
  assert.equal(prepared.questions[0].audio?.file, undefined);
  assert.equal(prepared.questions[0].audio?.url, '');
  assert.equal(prepared.questions[0].audio?.localOnly, true);
  assert.equal(draft.questions[0].audio?.file, file, 'Preparing the network copy must retain the local playable Blob');
  assert.equal(validQuiz(prepared), true);
  await assert.rejects(saveCustomQuizzes([draft]), /could not save uploaded audio/);
  assert.throws(() => attachedQuestionAudio(new File(['not audio'], 'file.txt')), /audio file/);
  const html = renderToStaticMarkup(createElement(QuestionAudioPlayer, { audio:{ ...audio, file:undefined, name:'The secret answer.mp3' }, localAudio:audio, startedAt:1, endsAt:30001 }));
  assert.equal(html.includes('The secret answer'), false, 'Live audio controls must not spoil a music question with its filename');
});
