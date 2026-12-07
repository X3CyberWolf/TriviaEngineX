import type { Quiz, QuestionAudio } from '../types/quiz';
import { validateEditorQuiz } from './quizSections';
export function downloadFile(blob: Blob, name: string) { const url=URL.createObjectURL(blob); const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000); }
async function dataUrl(blob: Blob): Promise<string> { return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(r.error);r.readAsDataURL(blob);}); }
async function embedImage(url?:string) { if(!url||url.startsWith('data:'))return url;const response=await fetch(url);if(!response.ok)throw new Error('Image could not be included: '+url);return dataUrl(await response.blob()); }
export async function exportQuizPack(quiz:Quiz) {
  const questions=[];
  for(const q of quiz.questions){const {audio,...rest}=q;let packedAudio; if(audio){const {file,...settings}=audio;packedAudio={...settings,...(file?{embeddedAudio:await dataUrl(file)}:{})};} questions.push({...rest,imageUrl:await embedImage(q.imageUrl),audio:packedAudio});}
  const sections=[]; for(const s of quiz.sections??[])sections.push({...s,coverImageUrl:await embedImage(s.coverImageUrl)});
  downloadFile(new Blob([JSON.stringify({format:'EngineX-quiz-pack',version:1,quiz:{...quiz,questions,sections:quiz.sections?sections:undefined}})],{type:'application/json'}),`${quiz.title.replace(/[^a-z0-9_-]+/gi,'-')}.enginex.json`);
}
export async function importQuizPack(file:File):Promise<Quiz> {
  if(file.size>150*1024*1024)throw new Error('Quiz pack exceeds 150 MB.');const pack=JSON.parse(await file.text());if(pack.format!=='EngineX-quiz-pack'||pack.version!==1||!Array.isArray(pack.quiz?.questions))throw new Error('Unsupported quiz pack.');
  const quiz:Quiz={...pack.quiz,id:`custom_${crypto.randomUUID()}`,isCustom:true,createdAt:Date.now(),questions:[]};
  for(const q of pack.quiz.questions){let audio:QuestionAudio|undefined;if(q.audio){const {embeddedAudio,...settings}=q.audio;audio=settings;if(embeddedAudio){if(typeof embeddedAudio!=='string'||!embeddedAudio.startsWith('data:'))throw new Error('Invalid embedded audio.');const blob=await(await fetch(embeddedAudio)).blob();if(blob.size>20*1024*1024)throw new Error('Audio clip exceeds 20 MB.');audio={...settings,file:blob,url:'',localOnly:true};}}quiz.questions.push({...q,audio});}
  const error=validateEditorQuiz(quiz);if(error)throw new Error(error);return quiz;
}
