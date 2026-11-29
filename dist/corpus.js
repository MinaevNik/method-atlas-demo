import {TOOLS,ENGINE_VERSION} from './catalog.js';
import {buildQuery,canonicalTool,normalizeVersion,corpusVersion} from './pipeline.js';
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const maxEvidencePerTool=100;
const organismList=value=>Array.isArray(value)?value.filter(name=>typeof name==='string'&&name.length<=120).slice(0,30):[];
function text(value,label,max=5000,fallback=''){if(value===undefined)return fallback;if(typeof value!=='string'||value.length>max)throw new Error('Некорректное поле: '+label);return value;}
function reviewObject(value,allowed,keys){if(value===undefined)return {};if(!plain(value))throw new Error('Некорректные ручные проверки');const result={};for(const [key,status] of Object.entries(value)){if(!allowed.includes(status))throw new Error('Некорректный статус проверки');if(keys.has(key))result[key]=status;}return result;}
export function validateCorpus(input){
 if(!plain(input)||input.schemaVersion!==1||!Array.isArray(input.articles)||input.articles.length>500||!plain(input.filters))throw new Error('Ожидается JSON-выборка Method Atlas v1 (до 500 статей)');
 const filters={organism:text(input.filters.organism,'организм',120),analysis:input.filters.analysis,from:Number(input.filters.from),to:Number(input.filters.to),limit:input.filters.limit===undefined?25:Number(input.filters.limit),keywords:text(input.filters.keywords,'тема поиска',150)};buildQuery(filters);
 if(!Number.isInteger(input.hitCount)||input.hitCount<input.articles.length||typeof input.createdAt!=='string'||!Number.isFinite(Date.parse(input.createdAt)))throw new Error('Некорректные сведения о выборке');
 const seen=new Set(),reviewKeys=new Set(),reviewAliases=new Map();
 const articles=input.articles.map(a=>{
  if(!plain(a)||!/^PMC\d+$/.test(a.pmcid)||seen.has(a.pmcid)||!Number.isInteger(a.year)||a.year<1990||a.year>2100||typeof a.methodsFound!=='boolean'||!Array.isArray(a.toolMatches)||a.toolMatches.length>100)throw new Error('Некорректная запись статьи');seen.add(a.pmcid);
  const matches=new Map();
  for(const m of a.toolMatches){
   if(!plain(m)||!TOOLS.some(t=>t.name===m.name)||!['candidate','confirmed','excluded'].includes(m.status)||!Array.isArray(m.evidence)||!m.evidence.length||m.evidence.length>maxEvidencePerTool)throw new Error('Некорректная запись инструмента');
   const version=normalizeVersion(text(m.version,'версия',200));
   const versions=m.versions===undefined?(version?version.split(/;\s*/):[]):m.versions;
   if(!Array.isArray(versions)||versions.length>20||versions.some(v=>typeof v!=='string'||v.length>100))throw new Error('Некорректные версии инструмента');
   const name=canonicalTool(m.name,version),tool=TOOLS.find(t=>t.name===name);
   if(m.stage!==tool.stage)throw new Error('Неизвестный этап инструмента');
   const evidence=m.evidence.map(e=>{
    if(!plain(e)||typeof e.text!=='string'||!e.text.trim()||typeof e.section!=='string')throw new Error('Некорректная цитата');
    const paragraph=text(e.paragraph,'абзац цитаты',50000);
    return {section:text(e.section,'заголовок раздела',1000),text:text(e.text,'цитата',5000),version:normalizeVersion(text(e.version,'версия в цитате',100)),analysis:['bulk','single','dna','rna',''].includes(e.analysis)?e.analysis:'',...(paragraph?{paragraph}:{})};
   });
   const normalized={name,stage:tool.stage,versions:[...new Set(versions.map(normalizeVersion).filter(Boolean))],version,status:m.status,evidence};normalized.version=normalized.versions.join('; ');
   if(matches.has(name)){
    const existing=matches.get(name);
    if(existing.evidence.length+evidence.length>maxEvidencePerTool)throw new Error('Слишком много цитат для одного инструмента');
    existing.evidence.push(...evidence);
    existing.versions=[...new Set([...existing.versions,...normalized.versions])];
    existing.version=existing.versions.join('; ');
   }else matches.set(name,normalized);
   reviewKeys.add(`${a.pmcid}|${name}`);reviewAliases.set(`${a.pmcid}|${m.name}`,`${a.pmcid}|${name}`);
  }
  const pmid=text(a.pmid,'PMID',30);if(pmid&&!/^\d+$/.test(pmid))throw new Error('Некорректный PMID');
  if(a.paragraphCount!==undefined&&(!Number.isInteger(a.paragraphCount)||a.paragraphCount<0))throw new Error('Некорректное число абзацев');
  return {pmcid:a.pmcid,pmid,doi:text(a.doi,'DOI',500),title:text(a.title,'название',5000),abstract:text(a.abstract,'аннотация',50000),year:a.year,...(['Europe PMC','NCBI PMC'].includes(a.xmlSource)?{xmlSource:a.xmlSource}:{}),firstPublicationDate:text(a.firstPublicationDate,'дата публикации',30),journal:text(a.journal,'журнал',1000),authors:text(a.authors,'авторы',10000),methodsFound:a.methodsFound,paragraphCount:a.paragraphCount||0,toolMatches:[...matches.values()],license:text(a.license,'лицензия',10000),licenseUrl:text(a.licenseUrl,'ссылка лицензии',2000),...(a.error?{error:text(a.error,'ошибка загрузки',2000)}:{}),methodsOrganisms:organismList(a.methodsOrganisms),methodsMentions:organismList(a.methodsMentions),contextSkippedTools:Array.isArray(a.contextSkippedTools)?a.contextSkippedTools.filter(n=>TOOLS.some(t=>t.name===n)):[]};
 });
 const rawReviews=input.reviews===undefined?{}:input.reviews;if(!plain(rawReviews))throw new Error('Некорректные ручные проверки');const translated={};for(const [key,status] of Object.entries(rawReviews))translated[reviewAliases.get(key)||key]=status;
 const reviews=reviewObject(translated,['candidate','confirmed','excluded'],reviewKeys);
 const articleReviews=reviewObject(input.articleReviews,['included','excluded','pending'],seen);
 const selectionKeys=['unavailableId','duplicate','year'];
 const selection=plain(input.selection)&&selectionKeys.every(key=>Number.isInteger(input.selection[key])&&input.selection[key]>=0)?Object.fromEntries(selectionKeys.map(key=>[key,input.selection[key]])):undefined;
 return {corpus:{schemaVersion:1,engineVersion:corpusVersion(text(input.engineVersion,'версия извлечения',30,'1.0.0')),createdAt:input.createdAt,source:text(input.source,'источник',500,'Europe PMC REST API'),filters,query:text(input.query,'запрос',10000),hitCount:input.hitCount,attemptedCount:articles.length,...(selection?{selection}:{}),articles},reviews,articleReviews,needsRefresh:corpusVersion(input.engineVersion)!==ENGINE_VERSION};
}
