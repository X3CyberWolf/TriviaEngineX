import type { Quiz } from '../types/quiz';
const LEGACY_KEY = 'velocity_custom_quizzes';
let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  return database ??= new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('xenos-quiz-engine',2);
    request.onupgradeneeded=()=>{
      const db=request.result, tx=request.transaction!;
      const legacy=db.objectStoreNames.contains('quizzes')?tx.objectStore('quizzes'):db.createObjectStore('quizzes');
      const records=db.createObjectStore('quizRecords',{keyPath:'id'}), metadata=db.createObjectStore('quizMetadata',{keyPath:'id'});
      const old=legacy.get('custom');old.onsuccess=()=>{
        const quizzes=validQuizzes(old.result);for(const quiz of quizzes){records.put(quiz);metadata.put(quizMetadata(quiz));}
        if(quizzes.length)legacy.delete('custom');
      };
    };
    request.onsuccess=()=>{request.result.onversionchange=()=>{request.result.close();database=undefined;};resolve(request.result);};
    request.onerror=()=>{database=undefined;reject(request.error);};
    request.onblocked=()=>{database=undefined;reject(new Error('Quiz storage is busy. Close older tabs and retry.'));};
  });
}
function validQuizzes(value:unknown):Quiz[]{return Array.isArray(value)?value.filter((q):q is Quiz=>q&&typeof q.id==='string'&&typeof q.title==='string'&&Array.isArray(q.questions)&&q.isCustom===true):[];}
function localQuizzes(){try{return validQuizzes(JSON.parse(localStorage.getItem(LEGACY_KEY)||'[]'));}catch{return [];}}
export function quizMetadata(quiz:Quiz):Quiz {const {questions,sections,...rest}=quiz;return {...rest,questions:[],questionCount:quiz.questionCount??questions.length,typicalTimeLimit:questions[0]?.timeLimit??quiz.typicalTimeLimit};}
function read<T>(db:IDBDatabase, store:string,key?:string):Promise<T>{return new Promise((resolve,reject)=>{const s=db.transaction(store,'readonly').objectStore(store);const request=key===undefined?s.getAll():s.get(key);request.onsuccess=()=>resolve(request.result as T);request.onerror=()=>reject(request.error);});}
async function persist(db:IDBDatabase,quizzes:Quiz[]){return new Promise<void>((resolve,reject)=>{const tx=db.transaction(['quizRecords','quizMetadata'],'readwrite');for(const quiz of quizzes){tx.objectStore('quizRecords').put(quiz);tx.objectStore('quizMetadata').put(quizMetadata(quiz));}tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
async function migrateLocal(db:IDBDatabase){const legacy=localQuizzes();if(!legacy.length)return;await persist(db,legacy);try{localStorage.removeItem(LEGACY_KEY);}catch{}}
export async function readCustomQuizMetadata():Promise<Quiz[]>{try{const db=await openDatabase();await migrateLocal(db);return (await read<Quiz[]>(db,'quizMetadata')).sort((a,b)=>b.createdAt-a.createdAt);}catch{return localQuizzes().map(quizMetadata);}}
export async function readCustomQuiz(id:string):Promise<Quiz|undefined>{try{const db=await openDatabase();await migrateLocal(db);return await read<Quiz|undefined>(db,'quizRecords',id)??localQuizzes().find(q=>q.id===id);}catch{return localQuizzes().find(q=>q.id===id);}}
// Keep the existing full collection API for callers that explicitly need all questions.
export async function readCustomQuizzes():Promise<Quiz[]>{try{const db=await openDatabase();await migrateLocal(db);return validQuizzes(await read<Quiz[]>(db,'quizRecords'));}catch{return localQuizzes();}}
export async function saveCustomQuiz(quiz:Quiz):Promise<void>{
  if(!quiz.questions.length)throw new Error('Cannot save a quiz without its questions.');
  try{const db=await openDatabase();await migrateLocal(db);await persist(db,[quiz]);}
  catch{if(quiz.questions.some(q=>q.audio?.file))throw new Error('This browser could not save uploaded audio. Allow browser storage and retry.');try{localStorage.setItem(LEGACY_KEY,JSON.stringify([quiz,...localQuizzes().filter(q=>q.id!==quiz.id)]));}catch{throw new Error('This device could not save the quiz. Free some browser storage and retry.');}}
}
export async function saveCustomQuizzes(quizzes:Quiz[]):Promise<void>{for(const quiz of quizzes)await saveCustomQuiz(quiz);}
