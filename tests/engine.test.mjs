import test from 'node:test';
import assert from 'node:assert/strict';
import {extractTools,summarize,buildQuery,makeCsv,assessScope,validateCorpus,fetchResource,searchArticles,corpusVersion,stageForTool,analyzeArticle} from '../dist/engine.js';
const extract=text=>extractTools([{section:'RNA-seq analysis',text}]);
const article=(id,matches=[],extras={})=>({pmcid:id,pmid:'1',title:'Arabidopsis thaliana RNA sequencing',doi:'',journal:'Test',year:2025,methodsFound:true,toolMatches:matches,...extras});
test('Picardtools MarkDuplicates is normalized to Picard with the nearby version',()=>assert.deepEqual(extract('The alignments were deduplicated using Picardtools MarkDuplicates (v.2.25.7).').map(m=>[m.name,m.version]),[['Picard','2.25.7']]));
test('versions do not include sentence punctuation',()=>assert.equal(extract('Read quality was checked using FastQC v0.11.9.')[0].version,'0.11.9'));
test('post-name negation is not a use',()=>assert.equal(extract('FastQC was not used for read quality control.').length,0));
test('negation with an intervening article is not a use',()=>assert.equal(extract('We did not use the FastQC software.').length,0));
test('a later positive occurrence survives an earlier negative one',()=>assert.equal(extract('Instead of FastQC, another method was used for sample A. We used FastQC v0.12.1 for sample B.')[0]?.version,'0.12.1'));
test('STAR gene is not the STAR aligner',()=>assert.equal(extract('The STAR gene was expressed in the RNA sequencing experiment.').length,0));
test('ordinary harmony is not software',()=>assert.equal(extract('Plants grew in harmony with the natural seasonal cycle.').length,0));
test('ordinary salmon is not software',()=>assert.equal(extract('Salmon sperm DNA was used as a blocking agent.').length,0));
test('Bowtie version 2 belongs to Bowtie2',()=>assert.equal(extract('Reads were aligned using Bowtie (version 2.2.3).')[0]?.name,'Bowtie2'));
test('TopHat version 2 belongs to TopHat2',()=>assert.equal(extract('Reads were aligned using TopHat version 2.1.1.')[0]?.name,'TopHat2'));
test('a word containing a tool name does not match',()=>assert.equal(extract('SuperSTAR and fastpase were examined.').length,0));
test('alias spelling remains supported',()=>assert.deepEqual(extract('Reads were processed with TrimGalore and CellRanger v8.0.1.').map(m=>m.name),['Trim Galore','Cell Ranger']));
test('zero-match methods remain in the denominator',()=>assert.equal(summarize([article('PMC1',extract('FastQC was used.')),article('PMC2')]).tools[0].percent,50));
test('duplicate articles do not inflate the denominator',()=>assert.equal(summarize([article('PMC1'),article('PMC1')]).eligible,1));
test('excluded tool does not remove a methods article',()=>{const s=summarize([article('PMC1',extract('FastQC was used.'))],{'PMC1|FastQC':'excluded'});assert.equal(s.eligible,1);assert.equal(s.tools.length,0);});
test('retrieval failures and absent methods do not enter denominator',()=>assert.equal(summarize([article('PMC1'),article('PMC2',[],{methodsFound:false}),article('PMC3',[],{error:'HTTP 404'})]).eligible,1));
test('export retains all evidence fragments',()=>{const match=extract('FastQC was used.')[0];match.evidence.push({section:'Validation',text:'Second evidence fragment'});assert.ok(makeCsv([article('PMC1',[match])]).includes('Second evidence fragment'));});
test('export neutralizes formulas',()=>assert.ok(makeCsv([article('PMC1',[],{title:'=HYPERLINK(1)'})]).includes("'=HYPERLINK(1)")));
test('invalid sample size is rejected',()=>assert.throws(()=>buildQuery({organism:'Arabidopsis thaliana',analysis:'bulk',from:2020,to:2025,limit:-1})));
test('inherited object keys are not analysis types',()=>assert.throws(()=>buildQuery({organism:'Arabidopsis thaliana',analysis:'toString',from:2020,to:2025})));
test('bulk search requires sequencing rather than transcriptome alone',()=>assert.ok(!buildQuery({organism:'Arabidopsis thaliana',analysis:'bulk',from:2020,to:2025}).includes('TITLE_ABS:transcriptome)')));
test('software version with version V prefix is recognized',()=>assert.equal(extract('We used FastQC software (version V0.10.1) to examine reads.')[0].version,'0.10.1'));
test('a later explicit aligner version stays attached to that aligner',()=>assert.equal(extract('Reads were mapped using STAR aligner with options (--quantMode GeneCounts) (version 2.7.10a).')[0].version,'2.7.10a'));
test('a later version of another tool is not borrowed',()=>assert.equal(extract('Reads were aligned using STAR and Salmon version 1.9.0.').find(m=>m.name==='STAR').version,''));
test('a version of an explicitly named package outside the catalog is not borrowed',()=>{
 const matches=extract('Differential analysis was performed using DESeq2 (version 1.42.0). For comparisons, the fold change determined using DESeq2 was shrunk with the ashr package (version 2.2.63, R version 4.3.2).');
 assert.deepEqual(matches.find(m=>m.name==='DESeq2').versions,['1.42.0']);
});
test('AgriGO version is not consumed as a name alias',()=>assert.equal(extract('GO analysis used agriGO v2.0.')[0].version,'2.0'));
test('multiple versions are preserved',()=>assert.deepEqual(extract('FastQC v0.11.9 was used in study A. FastQC v0.12.1 was used for validation.')[0].versions,['0.11.9','0.12.1']));
test('CLC chloride-channel gene is not CLC software',()=>assert.equal(extract('Expression of the CLC gene family was measured.').length,0));
test('CLC software and BiNGO are recognized in the audited article',()=>assert.deepEqual(extract('The CLC tool Differential Expression for Two Groups was used; GO analysis used BiNGO in Cytoscape v3.10.2.').map(m=>m.name),['CLC','BiNGO','Cytoscape']));
test('DNA tools in a separate DNA section do not count as RNA tools',()=>assert.deepEqual(extractTools([{section:'Whole-Genome Sequencing and Analysis',text:'FastQC v0.11.9 and minimap2 v2.24 were used.'},{section:'RNA-seq analysis',text:'HISAT2 v2.2.1 and Salmon v1.6.0 were used.'}],{analysis:'bulk'}).map(m=>m.name),['HISAT2','Salmon']));
test('RNA tools do not count in a DNA workflow',()=>assert.deepEqual(extractTools([{section:'RNA sequencing',text:'Reads were mapped with STAR and expression compared using DESeq2.'}],{analysis:'dna'}),[]));
test('mapping RNA to a reference genome assembly is RNA analysis',()=>assert.equal(extractTools([{section:'RNA-seq analysis',text:'Reads were mapped to the TAIR10 genome assembly using the STAR aligner.'}],{analysis:'bulk'})[0]?.name,'STAR'));
test('single-cell generic RNA sections remain eligible',()=>assert.equal(extractTools([{section:'RNA-seq data analysis',text:'Reads were processed using Cell Ranger v8.0.1.'}],{analysis:'single'})[0]?.name,'Cell Ranger'));
const filters={organism:'Arabidopsis thaliana',analysis:'bulk',from:2020,to:2025,limit:25,keywords:''};
test('rice title with Arabidopsis background is held for review',()=>assert.equal(assessScope(article('PMC1',[],{title:'RNA-sequencing data of Oryza sativa',abstract:'Compared to Arabidopsis thaliana.'}),filters).status,'pending'));
test('a legitimate cross-species paper can be manually included',()=>assert.equal(assessScope(article('PMC1',[],{title:'Gene of Peucedanum praeruptorum',abstract:'Transgenic Arabidopsis thaliana RNA-seq.'}),filters,{PMC1:'included'}).status,'included'));
test('scope reviews change the denominator and percentages',()=>{const a=article('PMC1',extract('FastQC was used.'));const b=article('PMC2',[],{title:'Oryza sativa RNA-seq',abstract:'Arabidopsis thaliana as reference'});assert.equal(summarize([a,b],{}, {filters}).eligible,1);assert.equal(summarize([a,b],{}, {filters,articleReviews:{PMC2:'included'}}).tools[0].percent,50);assert.equal(summarize([a,b],{}, {filters,articleReviews:{PMC1:'excluded'}}).eligible,0);});
const corpus=()=>({schemaVersion:1,engineVersion:'1.1.0',createdAt:'2026-11-06T00:00:00Z',filters,query:'test',hitCount:1,articles:[article('PMC1',extract('FastQC v0.11.9 was used.'))]});
test('valid corpus round-trips',()=>assert.equal(validateCorpus(corpus()).corpus.articles.length,1));
test('object-valued metadata is rejected before replacing state',()=>{const c=corpus();c.articles[0].journal={bad:true};assert.throws(()=>validateCorpus(c));});
test('invalid metadata year is rejected',()=>{const c=corpus();c.articles[0].year=9;assert.throws(()=>validateCorpus(c));});
test('duplicate PMCID imports are rejected',()=>{const c=corpus();c.hitCount=2;c.articles.push(c.articles[0]);assert.throws(()=>validateCorpus(c));});
test('null dates and noninteger hit counts are rejected',()=>{const c=corpus();c.createdAt=null;assert.throws(()=>validateCorpus(c));c.createdAt='2026-11-06';c.hitCount=1.1;assert.throws(()=>validateCorpus(c));});
test('article inclusion reviews round-trip',()=>{const c=corpus();c.articleReviews={PMC1:'excluded'};assert.equal(validateCorpus(c).articleReviews.PMC1,'excluded');});
test('manual pending is persisted and takes a confirmed match out of both counts',()=>{
 const input=corpus();
 input.articleReviews={PMC1:'pending'};
 input.reviews={'PMC1|FastQC':'confirmed'};
 const parsed=validateCorpus(input);
 const options={filters,articleReviews:parsed.articleReviews};
 const summary=summarize(parsed.corpus.articles,parsed.reviews,options);
 assert.deepEqual([summary.eligible,summary.scopePending,summary.confirmedMatches],[0,1,0]);
 assert.match(makeCsv(parsed.corpus.articles,parsed.reviews,options),/"false","false","PMC1\|FastQC\|1"/);
});
test('new context retains original excerpt and full paragraph across import and export',()=>{
 const input=corpus();
 const paragraph='The sequencing instrument produced raw reads. '.repeat(10)+'FastQC v0.11.9 was used.';
 input.articles[0].toolMatches=extract(paragraph);
 const match=validateCorpus(input).corpus.articles[0].toolMatches[0];
 assert.ok(match.evidence[0].text.startsWith('…'));
 assert.equal(match.evidence[0].paragraph,paragraph);
 assert.ok(makeCsv(input.articles).includes(paragraph));
});
test('import keeps all evidence when legacy and canonical names refer to the same tool',()=>{
 const input=corpus();
 const bowtie=(name,offset)=>({name,stage:'align',version:'2.2.3',status:'candidate',evidence:[1,2,3].map(i=>({section:'Mapping',text:`Bowtie alignment fragment ${i+offset}`}))});
 input.articles[0].toolMatches=[bowtie('Bowtie',0),bowtie('Bowtie2',3)];
 const {corpus: normalized}=validateCorpus(input);
 assert.equal(normalized.articles[0].toolMatches[0].evidence.length,6);
 assert.deepEqual(validateCorpus(normalized).corpus.articles[0].toolMatches,normalized.articles[0].toolMatches);
});
test('legacy Bowtie2 labels and reviews migrate together',()=>{const c=corpus();c.engineVersion='1.0.0';c.articles[0].toolMatches=[{name:'Bowtie',stage:'align',version:'2.2.3.',status:'candidate',evidence:[{section:'Mapping',text:'Bowtie v2.2.3 was used.'}]}];c.reviews={'PMC1|Bowtie':'confirmed'};const x=validateCorpus(c);assert.equal(x.corpus.articles[0].toolMatches[0].name,'Bowtie2');assert.equal(x.reviews['PMC1|Bowtie2'],'confirmed');assert.equal(x.needsRefresh,true);});
test('CSV includes article scope and all fragment contexts',()=>{const a=article('PMC1',extract('FastQC v0.11.9 was used.'));const csv=makeCsv([a],{},{filters,articleReviews:{PMC1:'excluded'}});assert.ok(csv.includes('Article status'));assert.ok(csv.includes('excluded'));assert.ok(csv.includes('Arabidopsis thaliana'));});
test('transient server errors retry once',async()=>{const original=globalThis.fetch;let count=0;globalThis.fetch=async()=>++count===1?new Response('',{status:503}):Response.json({ok:true});try{assert.deepEqual(await fetchResource('https://example.test'),{ok:true});assert.equal(count,2);}finally{globalThis.fetch=original;}});
test('a permanent 404 does not retry',async()=>{const original=globalThis.fetch;let count=0;globalThis.fetch=async()=>{count++;return new Response('',{status:404});};try{await assert.rejects(fetchResource('https://example.test'));assert.equal(count,1);}finally{globalThis.fetch=original;}});

test('HISAT, HISAT2, DESeq, DESeq2 and DEGSeq are distinct, and explicit version 2 disambiguates legacy spelling',()=>{
 assert.deepEqual(extract('Reads were aligned with HISAT v0.1.6 and HISAT 2.2.1. Expression was tested with DESeq, DESeq v2.1.0 and DEGSeq.').map(x=>x.name).sort(),['DEGSeq','DESeq','DESeq2','HISAT','HISAT2'].sort());
});
test('R requires evidence of the language or its version',()=>{
 assert.deepEqual(extract('The correlation R was 0.8. We used R version 4.3.1.').map(m=>[m.name,m.version]),[['R','4.3.1']]);
 assert.equal(extract('Samples were assigned to R to estimate the coefficient.').length,0);
});
test('mixed translational efficiency does not become evidence for bulk differential expression',()=>{
 const p={section:'Ribo-seq and RNA-seq',text:'RNA-seq reads were mapped with STAR. TE was estimated by dividing Ribo-seq reads by RNA-seq read counts using DESeq. ORFs were identified from ribosome footprint reads. Read counts for each predicted ORF were normalized using DESeq.'};
 assert.deepEqual(extractTools([p],{analysis:'bulk'}).map(m=>m.name),['STAR']);
});
test('a software example is skipped while a later explicit use remains',()=>{
 const result=extract('Other programs like StringTie can be used. The reads were assembled using StringTie.');
 assert.equal(result[0].evidence.length,1);
});
test('identical algorithm versions with minor formatting differences compare equal',()=>{
 assert.equal(corpusVersion(' v1.2 '),'1.2.0');
 const input=corpus();input.engineVersion=' 1.3.0 ';
 assert.equal(validateCorpus(input).needsRefresh,false);
});
test('transcriptome assembly is classified in the bulk workflow and exported consistently',()=>{
 const match=extract('Transcripts were assembled using Trinity.')[0];
 assert.equal(stageForTool(match,'bulk'),'quant');
 assert.equal(summarize([article('PMC1',[match])],{},{filters}).tools[0].stage,'quant');
 assert.match(makeCsv([article('PMC1',[match])],{},{filters}),/Количественная оценка/);
});
test('search separates hit count from eligible metadata and handles an empty response',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({hitCount:0});
  assert.deepEqual((await searchArticles({...filters,keywords:'empty meta result'})).results,[]);
  globalThis.fetch=async()=>Response.json({hitCount:9,resultList:{result:[
    {pmcid:'PMC1',firstPublicationDate:'2020-01-01',pubYear:2019},
    {pmcid:'PMC1',firstPublicationDate:'2020-01-01'},
    {pmcid:'PMC2',firstPublicationDate:'2026-01-01',pubYear:2025},
    {pmcid:'PMC3',pubYear:'2025'}, {pmcid:'PMC4'},null
  ]}});
  const found=await searchArticles(filters);
  assert.equal(found.hitCount,9);
  assert.deepEqual(found.rejected,{unavailableId:1,duplicate:1,year:2});
  assert.deepEqual(found.results.map(a=>a.pmcid),['PMC1','PMC3']);
 }finally{globalThis.fetch=original;}
});
test('only an open PMC record gets the same-ID NCBI fallback after a full-text error',async()=>{
 const calls=[];
 const original=globalThis.fetch;
 class Parser {
  parseFromString(value){return value==='xml'
   ? {getElementsByTagName(name){return name==='article'||name==='body'?[{getElementsByTagName(){return []}}]:[]}}
   : {body:{textContent:value}};}
 }
 try{
  globalThis.fetch=async url=>{
   calls.push(String(url));
   return calls.at(-1).includes('/fullTextXML')?new Response('',{status:404}):new Response('xml');
  };
  const record={pmcid:'PMC123',title:'test',pubYear:2025};
  assert.match((await analyzeArticle(record,undefined,Parser)).error,/404/);
  const open=await analyzeArticle({...record,isOpenAccess:'Y'},undefined,Parser);
  assert.equal(open.xmlSource,'NCBI PMC');
  assert.equal(calls.length,3);
  assert.match(calls[2],/db=pmc&id=123/);
 }finally{globalThis.fetch=original;}
});
test('barley mentioned only as a comparator does not enter the DNA denominator automatically',()=>{
 const filters={organism:'Hordeum vulgare',analysis:'dna'};
 assert.equal(assessScope(article('PMC1',[],{title:'Chromosome-scale genome assembly of Alopecurus aequalis',abstract:'The genome was compared with Hordeum vulgare.'}),filters).status,'pending');
 assert.equal(assessScope(article('PMC2',[],{title:'Biocultural vulnerability of traditional crops',abstract:'We compare black pea and barley (Hordeum vulgare). Sequencing was performed for Pisum sativum.'}),filters).status,'pending');
});
test('WGBS and transcript-level sections stay out of incompatible searches',()=>{
 const paragraphs=[
  {section:'DNA extraction and sequencing',text:'FastQC was used.'},
  {section:'Processing of WGBS data',text:'We used Bowtie2.'},
  {section:'Analysis of transcript levels',text:'Reads were aligned using STAR/2.7.9.'}
 ];
 assert.deepEqual(extractTools(paragraphs,{analysis:'bulk'}).map(m=>[m.name,m.version]),[['STAR','2.7.9']]);
 assert.deepEqual(extractTools(paragraphs,{analysis:'dna'}).map(m=>m.name),['FastQC']);
});

test('automatic exclusion needs both evidence from materials and a reference-only mention',()=>{
 const rice={pmcid:'PMC41',title:'Expression in Oryza sativa',abstract:'Homologues of Arabidopsis thaliana were previously reported.',methodsOrganisms:['Oryza sativa']};
 assert.equal(assessScope(rice,filters).status,'excluded');
 assert.equal(assessScope({...rice,methodsOrganisms:[]},filters).status,'pending');
 assert.equal(assessScope({...rice,abstract:'We compared Oryza sativa and Arabidopsis thaliana.'},filters).status,'pending');
 assert.equal(assessScope(rice,filters,{PMC41:'included'}).status,'included');
});
test('previous work and alternative examples do not count as authors’ use',()=>{
 const hits=extract('Previous studies used FastQC. We trimmed reads using Cutadapt instead of Trimmomatic.');
 assert.deepEqual(hits.map(h=>h.name),['Cutadapt']);
});

test('a method for an unavailable-sample contingency is not evidence that the authors applied it',()=>{
 assert.deepEqual(extract('We used DESeq2 for biological replicates, and edgeR (3.24.3) is used when replicates are unavailable.').map(m=>m.name),['DESeq2']);
 assert.deepEqual(extract('edgeR (3.24.3) was used when replicates were unavailable.').map(m=>m.name),['edgeR']);
});


test('each selected record contributes exactly one outcome',()=>{
 const selected=Array.from({length:100},(_,i)=>article('PMC'+(700+i),[],{title:'Arabidopsis thaliana bulk RNA-seq',...(i===99?{methodsFound:false}:{})}));
 const articleReviews=Object.fromEntries(selected.slice(81,99).map(a=>[a.pmcid,'pending']));
 const result=summarize(selected,{},{filters,articleReviews});
 assert.deepEqual(result.outcomes,{eligible:81,pending:18,manualExcluded:0,autoExcluded:0,missing:1,errors:0});
 assert.equal(Object.values(result.outcomes).reduce((a,b)=>a+b,0),100);
});

test('repeated transient Europe PMC XML failures temporarily prefer the same-ID NCBI mirror',async()=>{
 const {analyzeArticle:read}=await import('../dist/pipeline.js?provider-recovery');
 const calls=[];
 const previous=globalThis.fetch;
 class Parser {
  parseFromString(){return {getElementsByTagName(name){return ['article','body'].includes(name)?[{getElementsByTagName(){return []}}]:[]}};}
 }
 try{
  globalThis.fetch=async url=>{
   calls.push(String(url));
   return String(url).includes('/fullTextXML')?new Response('',{status:503}):new Response('xml');
  };
  for(let i=0;i<4;i++){
   const article=await read({pmcid:'PMC'+(300+i),title:'Test',abstractText:'Abstract',pubYear:2024,isOpenAccess:'Y'},undefined,Parser,{analysis:'dna'});
   assert.equal(article.xmlSource,'NCBI PMC');
  }
  assert.equal(calls.filter(url=>url.includes('/fullTextXML')).length,3);
  assert.equal(calls.length,7);
  assert.match(calls.at(-1),/db=pmc&id=303/);
 }finally{globalThis.fetch=previous;}
});


test('a metadata timeout at limit 100 uses ordered cursor pages without reducing the requested limit',async()=>{
 const {searchArticles:search}=await import('../dist/pipeline.js?pagination');
 const previous=globalThis.fetch;
 const calls=[];
 try{
  globalThis.fetch=async url=>{
   const params=new URL(url).searchParams;
   calls.push([params.get('pageSize'),params.get('cursorMark')]);
   if(params.get('pageSize')==='100')throw new DOMException('Timeout','TimeoutError');
   const cursor=params.get('cursorMark');
   const offset=cursor==='*'?0:Number(cursor);
   return Response.json({hitCount:143,nextCursorMark:String(offset+25),resultList:{result:Array.from({length:25},(_,i)=>({pmcid:'PMC'+(offset+i+1),pubYear:2023}))}});
  };
  const found=await search({...filters,limit:100});
  assert.equal(found.hitCount,143);
  assert.equal(found.results.length,100);
  assert.equal(found.results.at(-1).pmcid,'PMC100');
  assert.deepEqual(calls,[['100',null],['25','*'],['25','25'],['25','50'],['25','75']]);
 }finally{globalThis.fetch=previous;}
});
