import {API,TOOLS,STAGES,ENGINE_VERSION} from './catalog.js';
const tidy=value=>String(value??'').replace(/\s+/g,' ').trim();
const escapeRx=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function cleanTitle(value,Parser=globalThis.DOMParser){let text=String(value??'');if(!/[<&]/.test(text))return tidy(text);for(let i=0;i<2&&/[<&]/.test(text);i++){const doc=new Parser().parseFromString(text,'text/html');text=doc.body?doc.body.textContent:doc.documentElement.textContent;}return tidy(text);}
const children=node=>Array.from(node?.childNodes||[]).filter(n=>n.nodeType===1);
const descendants=(node,tag)=>Array.from(node?.getElementsByTagName(tag)||[]);
const directTitle=node=>tidy(children(node).find(n=>n.tagName==='title')?.textContent);
const heading=value=>tidy(value).replace(/^\d+(?:\.\d+)*[.)]?\s+/,'').replace(/[.:]\s*$/,'');
const rootMethods=/^(?:(?:materials?|patients?|subjects?|resources?)\s*(?:and|&)\s*)?(?:star\s+)?methods?(?:\s+(?:and|&)\s+materials?)?(?:\s*[:.].*)?$|^(?:experimental|research)\s+(?:procedures|methods|section|design)$|^methodology$/i;
const standaloneMethods=/^(?:(?:bioinformatic|computational|statistical)(?:s)?\s+(?:data\s+)?analys[ie]s|(?:bulk\s+|single[- ]cell\s+)?rna[- ]seq(?:uencing)?(?:\s+data)?(?:\s+(?:processing|analys[ie]s))?|sequence data analysis|data (?:processing|analysis)|sequencing and data analysis)$/i;
const excludedSection=/^(?:results?|discussion|introduction|abstract|conclusions?|references?|background)(?:\b|$)/i;
function insideExcluded(node){for(let p=node;p;p=p.parentNode)if(p.tagName==='sec'&&(excludedSection.test(heading(directTitle(p)))||/^(?:results|discussion|intro|conclusions)$/.test(p.getAttribute('sec-type')||'')))return true;return false;}
function sectionName(node,body){for(let p=node.parentNode;p&&p!==body;p=p.parentNode)if(p.tagName==='sec'&&directTitle(p))return directTitle(p);return 'Methods';}
export function parseMethods(xml,Parser=globalThis.DOMParser,diagnostics){
 if(!Parser)throw new Error('XML parser is unavailable');
 const doc=measure(diagnostics,'xmlParse',()=>new Parser().parseFromString(xml,'application/xml'));
 return measure(diagnostics,'methods',()=>readMethods(doc));
}
function readMethods(doc){
 if(descendants(doc,'parsererror').length||!descendants(doc,'article').length)throw new Error('Некорректный XML статьи');
 const body=descendants(doc,'body')[0];
 if(!body)throw new Error('В XML нет полного текста');
 const sections=descendants(body,'sec').filter(s=>!insideExcluded(s)&&(rootMethods.test(heading(directTitle(s)))||/^(?:methods|materials|materials[-_]and[-_]methods|experimental[-_]procedures)$/.test((s.getAttribute('sec-type')||'').toLowerCase())||standaloneMethods.test(heading(directTitle(s)))));
 const seen=new Set(),paragraphs=[];
 for(const section of sections)for(const node of descendants(section,'*').filter(n=>n.tagName==='p'||n.tagName==='tr')){
  if(seen.has(node)||insideExcluded(node)||['ref-list','abstract','supplementary-material'].some(tag=>node.closest(tag)))continue;seen.add(node);
  let parent=node.parentNode,inRow=false;while(parent&&parent!==section){if(parent.tagName==='tr'||parent.tagName==='p'){inRow=true;break;}parent=parent.parentNode;}if(inRow)continue;
  const clone=node.cloneNode(true);
  for(const child of descendants(clone,'sec'))if(insideExcluded(child))child.remove();
  for(const n of descendants(clone,'xref'))if(n.getAttribute('ref-type')==='bibr'&&/^[\s\d,;–—\-()[\]]+$/.test(n.textContent))n.parentNode.replaceChild(doc.createTextNode(' '),n);
  // Preserve textual software links and cross-references; only citation labels are removed.
  let text;
  if(node.tagName==='tr')text=children(clone).map(n=>n.textContent).join(' | ');else text=clone.textContent;
  text=tidy(text);if(text.length>8)paragraphs.push({section:sectionName(node,body),text});
 }
 const licenseNode=descendants(doc,'license')[0];
 return {methodsFound:paragraphs.length>0,paragraphs,license:tidy(licenseNode?.textContent),licenseUrl:licenseNode?.getAttribute('xlink:href')||descendants(licenseNode,'ext-link')[0]?.getAttribute('xlink:href')||''};
}
function analysisContexts(section){section=String(section||'').replace(/[‐‑–—]/g,'-');const types=[];if(/single[- ](?:cell|nucleus)|scRNA|snRNA|10[xX]|cell ranger|cell clustering/i.test(section))types.push('single');if(/\b(?:Ribo[- ]seq|ribosome profil|ribosome footprint)/i.test(section))types.push('ribo');if(/\b(?:sRNA[- ]seq|small RNA|miRNA[- ]seq)/i.test(section))types.push('small');if(/\b(?:ChIP[- ]seq|chromatin immunoprecipitation|ATAC[- ]seq|WGBS|whole[- ]genome bisulfite sequencing|bisulfite sequencing|DNA methylome)/i.test(section))types.push('chromatin');if(/\b(?:whole[- ]genome|variant call|DNA[- ]seq|DNA extraction and sequencing|genome resequencing|SNP call|GWAS)/i.test(section))types.push('dna');else if(/\bgenome assembly/i.test(section)&&!/(?:to|against|reference|TAIR[0-9]*)\b.{0,55}genome assembly/i.test(section))types.push('dna');if(/\bbulk\b/i.test(section)&&/rna|transcript/i.test(section))types.push('bulk');else if(/\brna[- ]seq|rna sequencing|transcriptome sequencing|analysis of transcript levels/i.test(section)&&!types.includes('single'))types.push('rna');return types;}
export function inferAnalysis(section){const types=analysisContexts(section);return types.length===1?types[0]:'';}
function contextConflicts(context,analysis){if(!analysis)return false;if(['ribo','small','chromatin'].includes(context))return true;return analysis==='dna'?['rna','bulk','single'].includes(context):analysis==='bulk'?['dna','single'].includes(context):analysis==='single'?['dna','bulk'].includes(context):false;}
const versionRx=/^[\s,;:(/]*(?:(?:software|program|tool|package)\s*)?[\s,;:(]*(?:(?:version|ver\.?)\s*)?(?:v\.?\s*)?(\d+\.\d+(?:\.[a-z0-9]+)*(?:[-_][a-z0-9]+)*)/i;
export function normalizeVersion(version){return String(version||'').replace(/[.,;:)\]]+$/g,'');}
export function canonicalTool(name,version){if(Number.parseInt(version,10)===2&&['Bowtie','TopHat','HISAT','DESeq'].includes(name))return name+'2';return name;}
function isNegated(before,after){return /(?:did\s+not\s+(?:use|run)|not\s+(?:used|performed)(?:\s+with)?|instead\s+of|rather\s+than|unlike|without(?:\s+using)?)\s+(?:(?:the|a|an)\s+)?$/i.test(before)||/^\s*(?:\([^)]{0,35}\)\s*)?(?:(?:software|tool|package)\s+)?(?:was|were|is|are|has|had)\s+(?:not|never)\s+(?:used|run|applied|performed)/i.test(after);}
const toolByName=new Map(TOOLS.map(tool=>[tool.name,tool]));
const toolMatchers=TOOLS.map(tool=>{
 const pattern='(?<![A-Za-z0-9])(?:'+tool.pattern+')(?![A-Za-z0-9])';
 return {tool,rx:new RegExp(pattern,['STAR','DAVID','R','MUSCLE'].includes(tool.name)?'g':'gi'),test:new RegExp(pattern,'i')};
});
export function extractTools(paragraphs,{analysis}={}){
 return extractMatches(paragraphs,analysis).toolMatches;
}
function extractMatches(paragraphs,analysis){
 const found=new Map(),skipped=new Set();
 const entries=paragraphs.map(p=>({...p,sectionContext:inferAnalysis(p.section)}));
 for(const {tool,rx} of toolMatchers){
  for(const p of entries){
   const {sectionContext}=p;
   for(const match of p.text.matchAll(rx)){
    const sentenceStart=[...p.text.slice(0,match.index).matchAll(/[.!?]\s+(?=[A-Z])/g)].at(-1);const sentenceEnd=p.text.slice(match.index).search(/[.!?]\s+(?=[A-Z])/);const sentence=p.text.slice(sentenceStart?sentenceStart.index+sentenceStart[0].length:0,sentenceEnd>=0?match.index+sentenceEnd+1:undefined);const sentenceTypes=analysisContexts(sentence);
    const preceding=p.text.slice(Math.max(0,(sentenceStart?.index||0)-280),sentenceStart?.index||0);
    if(/\b(?:predicted|translated) (?:ORFs?|open reading frames)\b/i.test(sentence)&&/\b(?:RiboTaper|ribosome footprints?)\b/i.test(preceding))sentenceTypes.push('ribo');
    const context=sentenceTypes.length===1?sentenceTypes[0]:sectionContext;
    const before=p.text.slice(Math.max(0,match.index-100),match.index),after=p.text.slice(match.index+match[0].length,match.index+match[0].length+120);
    if(isNegated(before,after)||/\b(?:tools?|programs?|packages?|software)\s+(?:such as|like)\s*$/i.test(before))continue;
    if(/\b(?:alternatives? to|possible alternatives? (?:include|are)|e\.g\.,?)\s+(?:the\s+)?$/i.test(before)||
       /\b(?:previous (?:studies|work)|other (?:researchers|authors|studies))\b[^.;]{0,65}\b(?:used|applied|ran)\s+(?:the\s+)?$/i.test(before))continue;
    if(/^\s+et\s+al\b/i.test(after))continue;
    if(/^\s*(?:\([^)]{1,35}\)\s*)?is used (?:when|if)\b[^.;]{0,65}\b(?:unavailable|absent|not available)\b/i.test(after))continue;
    if(tool.name==='R'){
     const explicit=/^(?:\s*[(,]?\s*(?:version|v\.?\s*\d|\d+\.\d+|statistical (?:suite|software|environment)|software|environment|programming language)\b)/i.test(after);
     const runtime=/\b(?:in|into|using|with|through)\s+(?:the\s+)?$/i.test(before)&&/^(?:\s+(?:package|scripts?)\b|\s*[,.(]|\s+(?:using|with|v\.?\d+)\b)/i.test(after);
     const packageRuntime=/^\s+package\b/i.test(after)&&/\b(?:used|implemented|performed|applied|computed|processed|calculated|conducted|analyzed|analysed|carried out)\b/i.test(sentence);
     if(/[\w./-]$/.test(before)||/^[.\d]*\//.test(after)||(!explicit&&!runtime&&!packageRuntime&&!/\b(?:statistical software|programming language)\s*$/i.test(before)))continue;
    }
    if(tool.name==='WGCNA'&&/^\s*\)?\s*(?:is a|offers a|refers to)\b/i.test(after))continue;
    if(tool.name==='MUSCLE'&&!/\b(?:align|comput|software|tool)\w*\b/i.test(sentence))continue;
    if(/\b(?:compared with|for comparison with|as described for)\s+(?:the\s+)?$/i.test(before)&&/\b(?:was|were|has|had)\s+(?:previously|originally)\b/i.test(after))continue;
    const tail=after.split(/[.!?]\s+(?=[A-Z])/)[0];
    const directVersion=tail.match(versionRx)?.[1];
    const packageVersion=tail.match(/^\s+(?:(?:Bioconductor|R)\s+)?(?:package|software|program)\s*\(\s*(?:v\.?\s*)?(\d+\.\d+(?:[.\w-]+)?)/i)?.[1];
    const datedRelease=tail.match(/^[\s(]*(?:software[\s(]+)?release\s+(\d{4}-\d{2}-\d{2})/i)?.[1];
    let version=normalizeVersion(directVersion||(tool.name!=='R'?packageVersion||datedRelease:'')||'');
    if(!version){
     const later=tail.match(/\bversion\s+v?\.?\s*(\d+\.\d+(?:\.[a-z0-9]+)*(?:[-_][a-z0-9]+)*)/i);
     if(later){
      const between=tail.slice(0,later.index);
      const namedPackage=/\b[a-z][\w.-]*\s+(?:package|software|program|tool|library)[(,:\s]*$/i.test(between);
      const catalogMatch=toolMatchers.some(({tool: other,test})=>other.name!==tool.name&&test.test(between));
      if(!namedPackage&&!catalogMatch&&(tool.name!=='R'||!/package/i.test(between)))version=normalizeVersion(later[1]);
     }
    }
    if(tool.name==='R'&&/^\d{4}\./.test(version))version='';
    const local=p.text.slice(Math.max(0,match.index-110),match.index+match[0].length+130);
    if(tool.name==='STAR'&&/^\s+(?:gene|protein|mutant|allele)\b/i.test(after))continue;
    if(['STAR','DAVID','Harmony','Salmon','Trinity','Canu','Flye','Monocle','Picard'].includes(tool.name)){
     if(tool.name==='Salmon'&&/^\s+(?:sperm|fish|DNA|tissue)\b/i.test(after))continue;
     if(!version&&!/(?:align|mapping|mapped|reads?|software|package|tool(?:kit)?|algorithm|enrich|quantif|transcriptom|assembler|assembled|genome assembly|batch.correct|integrat|clustering|trajector|normaliz|duplicate|MarkDuplicates|analyse[ds]?\s+(?:with|using))/i.test(local))continue;
    }
    const name=canonicalTool(tool.name,version),definition=toolByName.get(name)||tool;
    if(contextConflicts(sectionContext,analysis)||sentenceTypes.some(type=>contextConflicts(type,analysis))){skipped.add(name);continue;}
    if(!found.has(name))found.set(name,{name,stage:definition.stage,version:'',versions:[],evidence:[],status:'candidate'});
    const row=found.get(name);if(version&&!row.versions.includes(version))row.versions.push(version);row.version=row.versions.join('; ');
    const start=Math.max(0,match.index-105),end=Math.min(p.text.length,match.index+match[0].length+220);
    const text=(start?'…':'')+p.text.slice(start,end)+(end<p.text.length?'…':'');
    if((row.evidence.length<3||(version&&!row.evidence.some(e=>e.version===version)&&row.evidence.length<20))&&!row.evidence.some(e=>e.text===text&&e.section===p.section)){
     const paragraph=text!==p.text&&p.text.length<=50000?p.text:'';
     row.evidence.push({section:p.section,text,analysis:context,version,...(paragraph?{paragraph}:{})});
    }
   }
  }
 }
 return {toolMatches:[...found.values()],contextSkippedTools:[...skipped].filter(name=>!found.has(name))};
}

export const ANALYSES={
 bulk:{label:'bulk RNA-seq',query:'((TITLE_ABS:"RNA-seq" OR TITLE_ABS:"RNAseq" OR TITLE_ABS:"RNA sequencing" OR TITLE_ABS:"transcriptome sequencing") NOT (TITLE_ABS:"single-cell" OR TITLE_ABS:"single-nucleus" OR TITLE_ABS:"scRNA-seq" OR TITLE_ABS:"snRNA-seq")) OR TITLE_ABS:"bulk RNA-seq" OR TITLE_ABS:"bulk RNA sequencing"'},
 single:{label:'scRNA-seq',query:'(TITLE_ABS:"single-cell RNA" OR TITLE_ABS:"single-nucleus RNA" OR TITLE_ABS:"single cell RNA" OR TITLE_ABS:"single nucleus RNA" OR TITLE_ABS:"scRNA-seq" OR TITLE_ABS:"snRNA-seq" OR TITLE_ABS:"single cell transcriptome")'},
 dna:{label:'DNA · геномика',query:'(TITLE_ABS:"whole-genome sequencing" OR TITLE_ABS:"genome resequencing" OR TITLE_ABS:"genome assembly" OR TITLE_ABS:"whole genome resequencing")'}
};
export function buildQuery(filters){
 if(!filters||typeof filters.organism!=='string'||!tidy(filters.organism)||filters.organism.length>120||/[\u0000-\u001f]/.test(filters.organism))throw new Error('Укажите название организма (до 120 символов)');
 const organism=tidy(filters.organism).replace(/["\\]/g,'');if(!organism)throw new Error('Укажите название организма');
 const from=Number(filters.from),to=Number(filters.to);
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<1990||to>2100||from>to)throw new Error('Проверьте диапазон годов: от 1990 до 2100');
 if(!Object.hasOwn(ANALYSES,filters.analysis))throw new Error('Выберите тип исследования');
 if(filters.limit!==undefined&&(!Number.isInteger(Number(filters.limit))||Number(filters.limit)<1||Number(filters.limit)>100))throw new Error('Размер выборки: целое число от 1 до 100');
 if(filters.keywords!==undefined&&typeof filters.keywords!=='string')throw new Error('Тема поиска должна быть текстом');
 const keywords=tidy(filters.keywords).replace(/["\\]/g,'');if(keywords.length>150)throw new Error('Дополнительный запрос: до 150 символов');
 return `TITLE_ABS:"${organism}" AND (${ANALYSES[filters.analysis].query}) AND OPEN_ACCESS:Y AND IN_EPMC:Y AND SRC:MED AND FIRST_PDATE:[${from}-01-01 TO ${to}-12-31] NOT PUB_TYPE:review${keywords?` AND TITLE_ABS:"${keywords}"`:''}`;
}

function measure(diagnostics,key,work){
 if(!diagnostics)return work();
 const start=performance.now();
 try{return work();}finally{diagnostics[key]=(diagnostics[key]||0)+performance.now()-start;}
}
function increment(diagnostics,key){
 if(diagnostics)diagnostics[key]=(diagnostics[key]||0)+1;
}
function wait(ms,signal){
 signal?.throwIfAborted();
 if(ms<=0)return;
 return new Promise((resolve,reject)=>{
  const cleanup=()=>signal?.removeEventListener('abort',abort);
  const timer=setTimeout(()=>{cleanup();resolve();},ms);
  const abort=()=>{clearTimeout(timer);cleanup();reject(signal.reason);};
  signal?.addEventListener('abort',abort,{once:true});
 });
}
const nextRequest=new Map();
function deferHost(host,ms){nextRequest.set(host,Math.max(nextRequest.get(host)||0,Date.now()+ms));}
async function requestSlot(url,spacing,signal){
 if(!spacing)return;
 const host=new URL(url).host;
 let remaining;
 while((remaining=(nextRequest.get(host)||0)-Date.now())>0){
  if(remaining>30000){
   const error=new Error('Источник временно ограничил запросы');
   error.status=429;
   error.retryable=true;
   throw error;
  }
  await wait(remaining,signal);
 }
 signal?.throwIfAborted();
 nextRequest.set(host,Date.now()+spacing);
}
function retryDelay(value){
 if(!value)return 0;
 const ms=/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-Date.now();
 return Number.isFinite(ms)?Math.max(0,ms):0;
}
export async function fetchResource(url,{signal,format='json',timeout=20000,retries=1,retryTimeout=true,spacing=0,diagnostics}={}){
 for(let attempt=0;;attempt++){
  await requestSlot(url,spacing,signal);
  const combined=signal?AbortSignal.any([signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout);
  try{
   increment(diagnostics,'requests');
   const r=await fetch(url,{signal:combined,headers:{Accept:format==='json'?'application/json':'application/xml'}});
   if(!r.ok){
    const error=new Error('HTTP '+r.status);
    error.status=r.status;
    error.retryable=r.status===429||r.status>=500;
    error.retryAfter=retryDelay(r.headers?.get('Retry-After'));
    if(r.status===429||error.retryAfter)deferHost(new URL(url).host,Math.max(1000,error.retryAfter));
    throw error;
   }
   if(format!=='json')return await r.text();
   const body=await r.text();
   return measure(diagnostics,'metadataDecode',()=>JSON.parse(body));
  }catch(error){
   if(signal?.aborted||attempt>=retries||error.retryAfter>15000||(!retryTimeout&&error.name==='TimeoutError')||(!error.retryable&&!(error instanceof TypeError)&&error.name!=='TimeoutError'))throw error;
   await wait(Math.max(error.retryAfter||0,500*(attempt+1)),signal);
  }
 }
}
function cache(max,ttl,maxBytes=Infinity){
 const entries=new Map();
 let bytes=0;
 function remove(key){
  bytes-=entries.get(key)?.size||0;
  entries.delete(key);
 }
 return {
  get(key){
   const item=entries.get(key);
   if(!item)return;
   remove(key);
   if(item.expires<=Date.now())return;
   entries.set(key,item);
   bytes+=item.size;
   return item.value;
  },
  set(key,value,size=0){
   if(size>maxBytes)return;
   remove(key);
   entries.set(key,{value,size,expires:Date.now()+ttl});
   bytes+=size;
   while(entries.size>max||bytes>maxBytes)remove(entries.keys().next().value);
  }
 };
}
const searches=cache(16,10*60*1000);
const documents=cache(120,30*60*1000,30*1024*1024);
const extractions=cache(300,30*60*1000,30*1024*1024);

function searchRows(data){
 const rows=data?.resultList?.result??(data?.hitCount===0?[]:null);
 if(!Number.isInteger(data?.hitCount)||data.hitCount<0||!Array.isArray(rows))throw new Error('Europe PMC вернул некорректные результаты');
 return rows;
}
async function loadSearchPage(params,limit,signal,diagnostics){
 const request=(options,retryTimeout=true)=>fetchResource(API+'/search?'+options,{signal,diagnostics,spacing:250,retryTimeout});
 try{return await request(params,limit<=25);}
 catch(error){
  if(limit<=25||signal?.aborted||error.name!=='TimeoutError')throw error;
  // Ask for smaller pages if a large metadata response timed out. Keep the original limit and order.
  const paged=new URLSearchParams(params);
  paged.set('pageSize','25');
  paged.set('cursorMark','*');
  const rows=[];
  let hitCount;
  while(rows.length<Math.min(limit,hitCount??limit)){
   const page=await request(paged);
   const batch=searchRows(page);
   hitCount??=page.hitCount;
   if(batch.length===0&&rows.length<Math.min(limit,hitCount))throw new Error('Europe PMC вернул неполную выдачу');
   rows.push(...batch);
   if(rows.length>=Math.min(limit,hitCount))break;
   const next=page.nextCursorMark;
   if(!next||next===paged.get('cursorMark'))throw new Error('Europe PMC не вернул следующую страницу');
   paged.set('cursorMark',next);
  }
  return {hitCount,resultList:{result:rows}};
 }
}
export async function searchArticles(filters,signal,diagnostics){
 signal?.throwIfAborted();
 const query=buildQuery(filters);
 const limit=Number(filters.limit)||25;
 const params=new URLSearchParams({query,format:'json',pageSize:String(limit),resultType:'core'});
 const key=params.toString();
 const cached=searches.get(key);
 if(cached){increment(diagnostics,'metadataCacheHits');return cached;}
 const start=performance.now();
 let data;
 try{data=await loadSearchPage(params,limit,signal,diagnostics);}
 finally{if(diagnostics)diagnostics.search=performance.now()-start;}
 const found=measure(diagnostics,'metadata',()=>{
  const rows=searchRows(data);
  const seen=new Set();
  const rejected={unavailableId:0,duplicate:0,year:0};
  const results=[];
  for(const record of rows.slice(0,limit)){
   if(!/^PMC\d+$/.test(record?.pmcid||'')){rejected.unavailableId++;continue;}
   if(seen.has(record.pmcid)){rejected.duplicate++;continue;}
   const year=publicationYear(record);
   if(!Number.isInteger(year)||year<Number(filters.from)||year>Number(filters.to)){rejected.year++;continue;}
   seen.add(record.pmcid);
   results.push(record);
  }
  return {query,hitCount:data.hitCount,results,rejected};
 });
 searches.set(key,found);
 return found;
}
function publicationYear(record){
 const first=String(record.firstPublicationDate||'');
 return /^\d{4}-/.test(first)?Number(first.slice(0,4)):Number(record.pubYear);
}
export function stageForTool(tool,analysis) {
 if(tool.name==='Trinity'&&analysis==='bulk')return 'quant';
 if(tool.name==='UMI-tools'&&analysis==='bulk')return 'report';
 return tool.stage;
}
export const analysisStages={
 dna:['qc','trim','align','genome','enrich','report'],
 bulk:['qc','trim','align','quant','diff','enrich','report'],
 single:['qc','trim','single','align','quant','diff','enrich','report']
};


let europeFailures=0;
let preferNcbiUntil=0;
const transient=error=>error.retryable||error.name==='TimeoutError'||error instanceof TypeError;

async function europeXml(pmcid,signal,diagnostics){
 try{
  const xml=await fetchResource(API+'/'+pmcid+'/fullTextXML',{signal,format:'xml',timeout:10000,retries:0,spacing:250,diagnostics});
  europeFailures=0;
  preferNcbiUntil=0;
  return {xml,xmlSource:'Europe PMC'};
 }catch(error){
  if(!signal?.aborted&&transient(error)&&++europeFailures>=3){
   preferNcbiUntil=Date.now()+60000;
   europeFailures=0;
  }
  throw error;
 }
}
async function ncbiXml(pmcid,signal,diagnostics){
 const params=new URLSearchParams({db:'pmc',id:pmcid.slice(3),retmode:'xml'});
 const xml=await fetchResource('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?'+params,{signal,format:'xml',timeout:15000,retries:1,spacing:380,diagnostics});
 return {xml,xmlSource:'NCBI PMC'};
}
async function articleXml(record,signal,diagnostics){
 const {pmcid,isOpenAccess}=record;
 if(!/^PMC\d+$/.test(pmcid||''))throw new Error('Некорректный PMCID');
 const cached=isOpenAccess==='Y'&&documents.get(pmcid);
 if(cached){increment(diagnostics,'xmlCacheHits');return cached;}
 const start=performance.now();
 try{
  if(isOpenAccess==='Y'&&Date.now()<preferNcbiUntil){
   increment(diagnostics,'ncbiFirst');
   try{return await ncbiXml(pmcid,signal,diagnostics);}
   catch(error){
    signal?.throwIfAborted();
    return await europeXml(pmcid,signal,diagnostics);
   }
  }
  try{return await europeXml(pmcid,signal,diagnostics);}
  catch(error){
   if(signal?.aborted||isOpenAccess!=='Y'||(!transient(error)&&error.status!==404))throw error;
   return await ncbiXml(pmcid,signal,diagnostics);
  }
 }finally{
  if(diagnostics)diagnostics.xmlDownload=(diagnostics.xmlDownload||0)+performance.now()-start;
 }
}
export async function analyzeArticle(record,signal,Parser=globalThis.DOMParser,filters={},diagnostics){
 const base=measure(diagnostics,'metadata',()=>({
  pmcid:record.pmcid,pmid:record.pmid||'',doi:record.doi||'',title:cleanTitle(record.title,Parser),abstract:cleanTitle(record.abstractText||'',Parser),
  year:publicationYear(record),firstPublicationDate:String(record.firstPublicationDate||''),journal:record.journalTitle||record.journalInfo?.journal?.title||'',
  authors:record.authorString||'',toolMatches:[],methodsFound:false
 }));
 signal?.throwIfAborted();
 const key=[ENGINE_VERSION,filters.analysis,record.pmcid].join('|');
 const cached=record.isOpenAccess==='Y'&&extractions.get(key);
 if(cached){increment(diagnostics,'extractionCacheHits');return {...base,...cached};}
 try{
  const doc=await articleXml(record,signal,diagnostics);
  signal?.throwIfAborted();
  const parsed=parseMethods(doc.xml,Parser,diagnostics);
  const extracted=measure(diagnostics,'tools',()=>extractMatches(parsed.paragraphs,filters.analysis));
  const organismEvidence=measure(diagnostics,'scope',()=>detectMethodsOrganisms(parsed.paragraphs));
  const result={xmlSource:doc.xmlSource,methodsFound:parsed.methodsFound,paragraphCount:parsed.paragraphs.length,license:parsed.license,licenseUrl:parsed.licenseUrl,...extracted,...organismEvidence};
  if(record.isOpenAccess==='Y'&&parsed.methodsFound){
   documents.set(record.pmcid,doc,doc.xml.length*2);
   extractions.set(key,result,JSON.stringify(result).length*2);
  }
  return {...base,...result};
 }catch(error){if(signal?.aborted)throw error;return {...base,error:error.message};}
}
const species=[['Arabidopsis thaliana','A. thaliana','Arabidopsis'],['Hordeum vulgare','H. vulgare','barley'],['Triticum aestivum','T. aestivum','wheat'],['Zea mays','Z. mays','maize'],['Oryza sativa','O. sativa','rice'],['Silybum marianum','milk thistle'],['Nicotiana benthamiana','N. benthamiana'],['Meloidogyne chitwoodi','M. chitwoodi'],['Peucedanum praeruptorum'],['Solanum lycopersicum','tomato'],['Solanum tuberosum','potato'],['Glycine max','soybean'],['Pisum sativum','P. sativum','pea'],['Alopecurus aequalis','A. aequalis']];

const speciesPatterns=new WeakMap();
const mentions=(text,aliases)=>{
 if(!speciesPatterns.has(aliases))speciesPatterns.set(aliases,new RegExp('(?<![a-z])(?:'+aliases.map(escapeRx).join('|')+')(?![a-z])','i'));
 return speciesPatterns.get(aliases).test(text);
};
function detectMethodsOrganisms(paragraphs){
 const sampleContext=/\b(?:plant materials?|plant growth|plant cultivation|growth conditions|sample collection|biological materials?|seed sources?|culture conditions|plant samples?)\b/i;
 const material=paragraphs.filter(p=>sampleContext.test(p.section)).map(p=>p.text).join('\n');
 const methods=paragraphs.map(p=>p.text).join('\n');
 return {
  methodsOrganisms:species.filter(aliases=>mentions(material,aliases)).map(aliases=>aliases[0]),
  methodsMentions:species.filter(aliases=>mentions(methods,aliases)).map(aliases=>aliases[0])
 };
}
export function assessScope(article,filters={},articleReviews={}){
 const reasons=[];
 const target=tidy(filters.organism);
 const title=article.title||'', abstract=article.abstract||'';
 const titleOrganisms=species.filter(aliases=>mentions(title,aliases)).map(aliases=>aliases[0]);
 const methodOrganisms=article.methodsOrganisms||[];
 let autoStatus='included';
 if(target){
  const known=species.find(s=>s[0].toLowerCase()===target.toLowerCase());
  const aliases=known||[target];
  const targetInTitle=mentions(title,aliases);
  const targetInAbstract=mentions(abstract,aliases);
  const targetInMethods=methodOrganisms.includes(aliases[0]);
  const otherTitles=titleOrganisms.filter(name=>name!==aliases[0]);
  const otherAbstract=species.some(s=>s!==aliases&&mentions(abstract,s));
  // Confirm the other organism with sample methods and keep comparative cases for review.
  const statements=abstract.split(/(?<=\w[.!?])\s+(?=[A-Z])/).filter(sentence=>mentions(sentence,aliases));
  const comparisonOnly=statements.length && statements.every(sentence=>
   /\b(?:ortholog(?:ue)?s?|homolog(?:ue)?s?|reported|previously|reference (?:genome|species))\b/i.test(sentence)&&
   !/\b(?:compared|comparative|both|we (?:also )?(?:analy[sz]ed|sequenced)|grown|harvested|mutants?)\b/i.test(sentence));
  if(known&&!targetInTitle&&!targetInMethods&&!article.methodsMentions?.includes(known[0])&&otherTitles.length===1&&methodOrganisms.length===1&&methodOrganisms[0]===otherTitles[0]&&comparisonOnly){
   autoStatus='excluded';
   reasons.push('В материалах указан '+otherTitles[0]+'. Искомый организм упомянут в аннотации как справочный.');
  }else if(!targetInTitle&&!targetInMethods){
   if(otherTitles.length)reasons.push('Заголовок указывает на '+otherTitles.join(', ')+'. Уточните, для какого организма выполнен анализ.');
   else if(targetInAbstract&&otherAbstract)reasons.push('В аннотации несколько организмов. Уточните объект анализа.');
   if(!targetInAbstract)reasons.push('Искомый организм не подтверждён заголовком, аннотацией или описанием образцов.');
  }else if(!targetInTitle&&otherTitles.length){
   reasons.push('В заголовке и в описании образцов указаны разные организмы. Проверьте объект выбранного анализа.');
  }
  const metadata=title+' '+abstract;
  if(filters.analysis==='bulk'&&/single[- ](?:cell|nucleus)|scRNA[- ]?seq|snRNA[- ]?seq/i.test(metadata)&&!/\bbulk\b/i.test(metadata))reasons.push('Метаданные указывают на анализ отдельных клеток. Проверьте наличие bulk RNA-seq.');
  if(reasons.length&&autoStatus!=='excluded')autoStatus='pending';
 }
 const manual=articleReviews[article.pmcid];
 return {organisms:[...new Set([...titleOrganisms,...methodOrganisms])],status:['included','excluded','pending'].includes(manual)?manual:autoStatus,reasons,manual:!!manual};
}
export function corpusVersion(value) {
 const version=String(value??'').trim().replace(/^v(?=\d)/i,'');
 const numbers=/^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(version);
 return numbers?numbers.slice(1).map(n=>Number(n||0)).join('.'):version||'1.0.0';
}
export const hasUsableMethods=article=>article.methodsFound&&!article.error;
export const evidenceId=(pmcid,name,index)=>`${pmcid}|${name}|${index+1}`;

export function articleOutcome(article,scope){
 if(article.error)return 'errors';
 if(scope.status==='excluded')return scope.manual?'manualExcluded':'autoExcluded';
 if(scope.status==='pending')return 'pending';
 return article.methodsFound?'eligible':'missing';
}
export function summarize(articles,reviews={},options={}){
 const unique=[...new Map(articles.map(a=>[a.pmcid,a])).values()];
 const tools=new Map(),eligibleIds=[];
 const outcomes={eligible:0,pending:0,manualExcluded:0,autoExcluded:0,missing:0,errors:0};
 let inScope=0,allMethods=0,confirmedMatches=0,candidateMatches=0,scopePending=0,articleExcluded=0;
 for(const article of unique){
  const scope=options.scopeFor?options.scopeFor(article):assessScope(article,options.filters,options.articleReviews);
  if(scope.status==='included')inScope++;
  if(scope.status==='pending')scopePending++;
  if(scope.status==='excluded')articleExcluded++;
  if(hasUsableMethods(article))allMethods++;
  const outcome=articleOutcome(article,scope);
  outcomes[outcome]++;
  if(outcome!=='eligible')continue;
  eligibleIds.push(article.pmcid);
  const counted=new Set();
  for(const match of article.toolMatches){
   const status=reviews[article.pmcid+'|'+match.name]||match.status;
   if(status==='excluded'||counted.has(match.name))continue;
   counted.add(match.name);
   if(!tools.has(match.name))tools.set(match.name,{name:match.name,stage:stageForTool(match,options.filters?.analysis),count:0,confirmed:0,articles:[]});
   const row=tools.get(match.name);
   row.count++;
   row.articles.push(article.pmcid);
   if(status==='confirmed'){row.confirmed++;confirmedMatches++;}else candidateMatches++;
  }
 }
 const list=[...tools.values()].map(t=>({...t,percent:outcomes.eligible?Math.round(t.count/outcomes.eligible*1000)/10:0}));
 return {total:unique.length,inScope,loaded:unique.length-outcomes.errors,eligible:outcomes.eligible,eligibleIds,allMethods,scopePending,articleExcluded,
  confirmedMatches,candidateMatches,tools:list.sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)),
  methodsMissing:unique.length-outcomes.errors-allMethods,errors:outcomes.errors,outcomes};
}
export function makeCsv(articles,reviews={},options={}){
 const rows=[['PMCID','PMID','DOI','Title','Year','Journal','Methods found','Article status','Scope note','Tool','Version','Stage','Review status','Evidence section','Evidence','Evidence context','Source URL','Query organism','Query analysis','In frequency denominator','Counts for tool','Evidence ID','Evidence paragraph','XML source','Article review source','Observed organisms','Engine version','Article outcome','Unique article-tool count']];
 const counted=new Set();
 for(const a of articles){
  const scope=assessScope(a,options.filters,options.articleReviews);
  const eligible=scope.status==='included'&&hasUsableMethods(a);
  for(const m of a.toolMatches.length?a.toolMatches:[null]){
   const status=m?(reviews[`${a.pmcid}|${m.name}`]||m.status):a.error?'retrieval_error':'no_match';
   for(const [index,e] of (m?.evidence?.length?m.evidence:[null]).entries()){
    const key=a.pmcid+'|'+m?.name;
    const first=eligible&&!!m&&status!=='excluded'&&!counted.has(key);
    if(first)counted.add(key);
    rows.push([a.pmcid,a.pmid,a.doi,a.title,a.year,a.journal,a.methodsFound,scope.status,scope.reasons.join(' '),m?.name||'',e?.version||m?.version||'',STAGES.find(s=>m&&s.id===stageForTool(m,options.filters?.analysis))?.name||'',status,e?.section||'',e?.text||'',e?.analysis||'',`https://europepmc.org/articles/${a.pmcid}`,options.filters?.organism||'',options.filters?.analysis||'',eligible,eligible&&!!m&&status!=='excluded',e?evidenceId(a.pmcid,m.name,index):'',e?.paragraph||'',a.xmlSource||'',scope.manual?'manual':'automatic',scope.organisms.join('; '),options.engineVersion||'',articleOutcome(a,scope),first]);
   }
  }
 }
 const cell=value=>{let s=String(value??'');if(/^[\s]*[=+@\-]|^[\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
