import {STAGES,TOOLS,ANALYSES,ENGINE_VERSION,searchArticles,analyzeArticle,summarize,makeCsv,buildQuery,assessScope,validateCorpus,hasUsableMethods,articleOutcome,evidenceId,corpusVersion,analysisStages,stageForTool} from './engine.js';
import {readSnapshot,writeSnapshot} from './storage.js';

const $=s=>document.querySelector(s);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={dashboard:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',paper:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h6',layers:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',book:'M12 7c-3-3-7-3-10-2v15c3-1 7-1 10 2 3-3 7-3 10-2V5c-3-1-7-1-10 2ZM12 7v15',help:'M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4M12 17h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',sliders:'M4 4v7m0 4v5M12 4v3m0 4v9M20 4v11m0 4v1M1 11h6M9 7h6M17 15h6',search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',plus:'M12 5v14M5 12h14',refresh:'M20 7a9 9 0 1 0 1 8M20 2v5h-5',close:'m6 6 12 12M6 18 18 6',check:'m5 12 4 4L19 6',chart:'M4 20V10M12 20V4M20 20v-7',flask:'M9 3h6M10 3v7L4 20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1l-6-10V3M8 15h8',arrow:'M5 12h14m-5-5 5 5-5 5',info:'M12 11v6M12 7h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0'};
const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.paper}"/></svg>`;
const hydrateIcons=()=>document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const labels = {overview: 'Обзор выборки', articles: 'Публикации', tools: 'Инструменты', methodology: 'Методология', guide: 'Руководство пользователя'};
const subtitles = {
 overview: 'Биоинформатические инструменты в открытых публикациях о растениях.',
 articles: 'Поиск по выборке, первоисточники и проверка извлечённых методов.',
 tools: 'Словарь инструментов, этапы анализа и частоты в текущей выборке.',
 methodology: 'Источники, правила извлечения и границы интерпретации результатов.',
 guide: 'Как найти публикации и работать с выборкой.'
};
const percentFormatter = new Intl.NumberFormat('ru-RU', {style: 'percent', maximumFractionDigits: 1});
const collator = new Intl.Collator('ru', {sensitivity: 'base', numeric: true});
const formatPercent = value => percentFormatter.format(value / 100);
let renderedPage;
const state={corpus:null,reviews:{},articleReviews:{},articleFilter:'all',articleSort:'relevance',page:'overview',stage:'',articleSearch:'',toolSearch:'',toolView:'table',toolScope:'all',toolSort:'frequency',tablePage:1,busy:false,controller:null,modal:null};
let scopeCache=new WeakMap(),cachedSummary;
const summaryOptions=()=>({filters:state.corpus?.filters,articleReviews:state.articleReviews,engineVersion:state.corpus?.engineVersion,scopeFor});
function currentSummary(){
 return cachedSummary??=summarize(state.corpus.articles,state.reviews,summaryOptions());
}
function scopeFor(article){
 if(!scopeCache.has(article))scopeCache.set(article,assessScope(article,state.corpus.filters,state.articleReviews));
 return scopeCache.get(article);
}
function invalidateSummary(article){
 cachedSummary=undefined;
 if(article)scopeCache.delete(article);
 else scopeCache=new WeakMap();
}
function resetArticleFilters(filter = 'all') {
 Object.assign(state, {articleFilter: filter, articleSearch: '', stage: '', tablePage: 1});
}
function installCorpus(corpus,reviews={},articleReviews={}){
 Object.assign(state,{corpus,reviews,articleReviews});
 resetArticleFilters();
 invalidateSummary();
 fillForm(corpus.filters);
}
let toastTimer;
const stageById=id=>STAGES.find(s=>s.id===id);
const studyStage=tool=>stageForTool(tool,state.corpus.filters.analysis);
const orderedStages=summary=>[...new Set([...analysisStages[state.corpus.filters.analysis],...summary.tools.map(tool=>tool.stage)])].map(stageById);
const sourceUrl=a=>`https://europepmc.org/articles/${a.pmcid}`;
const reviewStatus=(a,m)=>state.reviews[`${a.pmcid}|${m.name}`]||m.status;
const includedMatches=a=>a.toolMatches.filter(m=>reviewStatus(a,m)!=='excluded');
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,3800);}
function notice(message,success=false){$('#notice').textContent=message;$('#notice').className='notice'+(success?' success':'');$('#notice').hidden=!message;}
async function save(){
 const snapshot=JSON.stringify({...state.corpus,reviews:state.reviews,articleReviews:state.articleReviews});
 const persisted=await writeSnapshot(snapshot);
 $('#storage-warning').textContent=persisted?'':'Браузер не смог сохранить выборку. Скачайте JSON, чтобы сохранить изменения.';
 $('#storage-warning').hidden=persisted;
 return persisted;
}
function setBusy(busy){
 state.busy=busy;
 for(const control of $('#search-form').elements)control.disabled=busy;
 $('#reset-btn').disabled=busy;
 $('#import-btn').disabled=busy;
 $('#progress-panel').hidden=!busy;
 $('#cancel-btn').hidden=!state.controller;
 $('#cancel-btn').disabled=false;
 $('#export-btn').disabled=!state.corpus;
 updateSearchDraft();
}
function setProgress(message,done,total){
 $('#progress-text').textContent=message;
 const progress=$('#search-progress');
 progress.hidden=total===0;
 if(total>0){progress.max=total;progress.value=done;}
 else progress.removeAttribute('value');
}
function formFilters(){return {organism:$('#organism').value==='custom'?$('#custom-organism').value.trim():$('#organism').value,analysis:$('#analysis').value,from:Number($('#from').value),to:Number($('#to').value),limit:Number($('#limit').value),keywords:$('#keywords').value.trim()};}
function fillForm(filters){const exists=[...$('#organism').options].some(o=>o.value===filters.organism);$('#organism').value=exists?filters.organism:'custom';$('#custom-organism').value=exists?'':filters.organism;$('#custom-organism-field').hidden=exists;$('#custom-organism').required=!exists;$('#analysis').value=filters.analysis;$('#from').value=filters.from;$('#to').value=filters.to;if(![...$('#limit').options].some(o=>o.value===String(filters.limit)))$('#limit').add(new Option('До '+filters.limit+' статей',String(filters.limit)));$('#limit').value=String(filters.limit);$('#keywords').value=filters.keywords||'';updateSearchDraft();}
function updateSearchDraft() {
 const active = state.corpus?.filters;
 const changed = active && Object.entries(formFilters()).some(([key, value]) => {
  const loaded = active[key];
  return value !== (typeof loaded === 'string' ? loaded.trim() : loaded);
 });
 let message = '';
 if (changed) {
  message = state.busy
   ? 'Параметры изменены. Пока показана предыдущая выборка.'
   : 'Параметры изменены. Для обновления результатов запустите поиск.';
 }
 const status = $('#search-draft');
 if (status.textContent !== message) status.textContent = message;
}
const isDemo = () => state.corpus?.source === 'Демонстрационная выборка';
function collectionHeader(summary) {
 const {filters, articles, createdAt} = state.corpus;
 $('#collection-label').textContent = isDemo() ? 'Сохранённая демонстрационная выборка' : 'Текущая выборка';
 const date = new Date(createdAt).toLocaleDateString('ru-RU', {timeZone: 'Europe/Moscow'});
 $('#collection-name').textContent = `${filters.organism} · ${ANALYSES[filters.analysis].label}`;
 $('#collection-detail').textContent = `${filters.from}–${filters.to} · ${articles.length} публ. · сформирована ${date}`;
 $('#nav-count').textContent = articles.length;
 $('#snapshot-note').hidden=corpusVersion(state.corpus.engineVersion)===ENGINE_VERSION;

 const scopeNotice = $('#scope-notice');
 const pending=summary.outcomes.pending;
 scopeNotice.hidden=!pending;
 scopeNotice.innerHTML=pending?'<span>Статей на проверке — <strong>'+pending+'</strong></span><button class="text-button" data-show-pending>Показать статьи на проверке</button>':'';
 $('#export-btn').disabled = false;
}
function metrics(summary) {
 const {hitCount,selection}=state.corpus;
 const entries = [
  ...(isDemo()
    ? [['Статьи в примере', summary.total, 'сохранённая подборка'], ['Найдено инструментов', summary.tools.length, 'в статьях, включённых в расчёт']]
    : [['Найдено в Europe PMC', hitCount.toLocaleString('ru-RU'), 'все результаты запроса'], ['Отобрано', summary.total, 'публикации после удаления дублей']]),
  ['Загружены полные тексты', summary.loaded, 'получены из открытых источников'],
  ['Найдены разделы методов', summary.allMethods, 'в полном тексте статей'],
  ['В расчёте частот', summary.eligible, 'прошли отбор, разделы методов найдены']
 ];
 const {outcomes}=summary;
 const breakdown=[['в расчёте',outcomes.eligible],['на проверке',outcomes.pending],['исключено вручную',outcomes.manualExcluded],
  ['исключено автоматически',outcomes.autoExcluded],['методы не распознаны',outcomes.missing],['не удалось загрузить',outcomes.errors]];
 const removed=selection?selection.unavailableId+selection.duplicate+selection.year:0;
 const selectionNote=removed?'До загрузки отсеяно '+removed+' из '+(summary.total+removed)+' записей ответа (без PMCID '+selection.unavailableId+', повторы '+selection.duplicate+', вне периода '+selection.year+').':'';
 return '<dl class="metrics" aria-label="Сводные показатели выборки">'+entries.map(([label,value,note])=>
  '<div class="metric"><dt>'+label+'</dt><dd class="metric-value">'+value+'</dd><dd class="metric-note">'+note+'</dd></div>').join('')+
  '</dl><p class="sample-fates" aria-label="Исходы отбора">Из '+summary.total+' отобранных · '+
  breakdown.filter(([_,value],index)=>index===0||value>0).map(([label,value])=>'<span><strong>'+value+'</strong> '+label+'</span>').join(' · ')+
  (selectionNote?' <span>'+selectionNote+'</span>':'')+'</p>';
}
function stageFilter(){return state.stage?`<div class="stage-filter">Этап: ${esc(stageById(state.stage).name)}<button data-clear-stage aria-label="Сбросить фильтр этапа">×</button></div>`:'';}
function frequencyChart(summary) {
 const matching = summary.tools.filter(tool => !state.stage || tool.stage === state.stage);
 const tools = matching.slice(0, 7);
 return `<section class="frequency-section" aria-labelledby="frequency-title">
  <div class="section-heading">
   <h2 id="frequency-title">Частота обнаружения инструментов</h2>
   <p>Статей в расчёте — ${summary.eligible} из ${summary.total} · инструментов — ${matching.length}${matching.length > tools.length ? ` · первые ${tools.length} по частоте` : ''}</p>
  </div>
  ${tools.length ? `<div class="chart">
   <div class="bar-scale" aria-hidden="true"><span></span><div><span>0</span><span>25</span><span>50</span><span>75</span><span>100%</span></div><span></span></div>
   ${tools.map(tool => `<button class="bar-row" data-tool="${esc(tool.name)}" aria-label="${esc(tool.name)}, ${formatPercent(tool.percent)}, ${tool.count} из ${summary.eligible} статей. Открыть цитаты">
    <span class="bar-name">${esc(tool.name)}</span>
    <span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:${tool.percent}%"></span></span>
    <span class="bar-percent">${formatPercent(tool.percent)} <span class="bar-count">${tool.count} / ${summary.eligible}</span></span>
   </button>`).join('')}
  </div>` : '<p class="empty-state">Для этого набора данных нет инструментов в расчёте частот.</p>'}
  <p class="chart-foot">${summary.candidateMatches ? 'Предварительная статистика. ' : ''}Совпадений подтверждено вручную — ${summary.confirmedMatches} · без ручной проверки — ${summary.candidateMatches}. Сумма долей может превышать 100%.</p>
 </section>`;
}
function stagesCard(summary) {
 return `<section class="stages-section" aria-labelledby="stages-title">
  <div class="section-heading"><h2 id="stages-title">Этапы анализа</h2><p>${esc(ANALYSES[state.corpus.filters.analysis].label)} · нажмите на этап для фильтрации</p></div>
  <div class="stage-columns" aria-hidden="true"><span>Этап</span><span>Инстр.</span><span>Статьи</span></div>
  <ol class="stage-list">
   ${orderedStages(summary).map(stage => {
    const tools = summary.tools.filter(tool => tool.stage === stage.id);
    const count = new Set(tools.flatMap(tool => tool.articles)).size;
    return `<li><button class="stage-row ${state.stage === stage.id ? 'selected' : ''}" data-stage="${stage.id}" aria-pressed="${state.stage === stage.id}" aria-label="${esc(stage.name)}. Инструментов ${tools.length}. Статей ${count}.">
     <span class="stage-text">${esc(stage.name)}</span>
     <span class="stage-count">${tools.length}</span><span class="stage-count">${count}</span>
    </button></li>`;
   }).join('')}
  </ol>
  <p class="chart-foot">Категории инструментов по назначению.</p>
 </section>`;
}
function articleList(preview = false) {
 const query = state.articleSearch.trim().toLocaleLowerCase();
 const rows = state.corpus.articles.filter(article => {
  const outcome=articleOutcome(article,scopeFor(article));
  const eligible=outcome==='eligible';
  const filter=state.articleFilter;
  const matchesFilter=filter==='included'?eligible:filter==='excluded'?outcome==='manualExcluded'||outcome==='autoExcluded':outcome===filter;
  if(!preview&&filter!=='all'&&!matchesFilter)return false;
  if (state.stage && (!eligible || !includedMatches(article).some(match => studyStage(match) === state.stage))) return false;
  const searchable = [article.title, article.pmcid, article.pmid, article.doi, article.journal, article.authors, ...article.toolMatches.map(match => match.name)];
  return preview || !query || searchable.join(' ').toLocaleLowerCase().includes(query);
 });
 if (preview) return rows;
 if (state.articleSort === 'year') return rows.sort((a, b) => b.year - a.year);
 if (state.articleSort === 'title') return rows.sort((a, b) => collator.compare(a.title, b.title));
 if (state.articleSort === 'status') {
  const rank = new Map(rows.map(article => {
   const scope = scopeFor(article).status;
   return [article.pmcid, scope === 'pending' ? 0 : scope === 'excluded' ? 4 : article.error ? 1 : !article.methodsFound ? 2 : 3];
  }));
  return rows.sort((a, b) => rank.get(a.pmcid) - rank.get(b.pmcid));
 }
 return rows;
}
function articleTable(preview = false, summary = currentSummary()) {
 const articles = articleList(preview);
 const perPage = preview ? 5 : 10;
 const pages = Math.max(1, Math.ceil(articles.length / perPage));
 state.tablePage = Math.min(state.tablePage, pages);
 const start = (state.tablePage - 1) * perPage;
 const rows = articles.slice(start, start + perPage);
 const total = state.corpus.articles.length;
 const filtered = Boolean(state.stage || (!preview && (state.articleFilter !== 'all' || state.articleSearch.trim())));
 const displayCount = preview || filtered ? `Показано ${preview ? rows.length : articles.length} из ${total}` : `${total} в выборке`;
 const scopeOptions = [['all', 'Все статьи'], ['included', 'В расчёте'], ['pending', 'Проверить объект'], ['excluded', 'Исключённые'], ['missing','Методы не распознаны'], ['errors','Ошибки загрузки']];
 const sortOptions = [['relevance', 'По релевантности'], ['year', 'Сначала новые'], ['title', 'По названию'], ['status', 'По статусу']];
 return `<section class="table-card" aria-labelledby="articles-heading">
  <div class="table-head">
   <div><h2 id="articles-heading">${preview ? 'Публикации в выборке' : 'Результаты выборки'}</h2><p>${displayCount} · ${summary.eligible} в расчёте частот</p></div>
   ${preview ? '<a href="#articles" class="text-button" data-show-all-articles>Все публикации</a>' : `<div class="article-controls">
    <label class="search-small">${icon('search')}<input id="article-search" type="search" aria-label="Поиск в выборке" placeholder="Название, DOI, PMID, инструмент" value="${esc(state.articleSearch)}"></label>
    <select id="scope-filter" aria-label="Включение статей в статистику">${scopeOptions.map(([value, label]) => `<option value="${value}" ${state.articleFilter === value ? 'selected' : ''}>${label}</option>`).join('')}</select>
    <select id="article-sort" aria-label="Сортировка публикаций">${sortOptions.map(([value, label]) => `<option value="${value}" ${state.articleSort === value ? 'selected' : ''}>${label}</option>`).join('')}</select>
   </div>`}
  </div>
  ${rows.length ? `<div class="table-scroll" tabindex="0" role="region" aria-label="Таблица публикаций">
   <table class="article-table">
    <colgroup><col><col class="year-col"><col class="matches-col"><col class="status-col"></colgroup>
    <thead><tr><th scope="col">Публикация</th><th scope="col" class="numeric">Год</th><th scope="col">Инструменты</th><th scope="col">Учёт и методы</th></tr></thead>
    <tbody>${rows.map(article => {
     const matches = includedMatches(article);
     const scope = scopeFor(article);
     const outcome=articleOutcome(article,scope);
     const status={eligible:'В расчёте',pending:'Проверить объект',manualExcluded:'Исключена вручную',
      autoExcluded:'Исключена автоматически',errors:'Ошибка загрузки',missing:'Методы не распознаны'}[outcome];
     return `<tr>
      <th scope="row"><button class="article-title" data-article="${article.pmcid}">${esc(article.title)}</button><div class="article-meta article-identifiers"><span>${esc(article.journal || article.pmcid)}</span></div></th>
      <td class="year-cell numeric">${article.year}</td>
      <td>${matches.length ? `<span class="match-names">${matches.slice(0, 3).map(match => esc(match.name)).join(', ')}</span>${matches.length > 3 ? ` <button class="more-tools text-button" data-article="${article.pmcid}" aria-label="Ещё инструментов ${matches.length - 3}. Открыть статью ${article.pmcid}">+${matches.length - 3}</button>` : ''}` : `<span class="article-meta">${article.toolMatches.length ? 'Все совпадения исключены' : 'Нет совпадений'}</span>`}</td>
      <td><span class="status-label ${status === 'В расчёте' ? '' : 'warning'}">${status}</span>${['pending','manualExcluded','autoExcluded'].includes(outcome) ? `<div class="article-meta">${article.error ? 'Ошибка загрузки' : article.methodsFound ? 'Методы извлечены' : 'Методы не найдены'}</div>` : ''}</td>
     </tr>`;
    }).join('')}</tbody>
   </table>
  </div>` : `<div class="empty-state"><h3>${total && filtered ? 'По текущим фильтрам статей нет' : 'Статей не найдено'}</h3>
   ${total && filtered ? '<button class="text-button" data-show-all-articles>Показать все статьи</button>' : '<p>Для нового поиска откройте параметры поиска.</p>'}
  </div>`}
  <div class="table-bottom">
   <span>${rows.length ? `${start + 1}–${start + rows.length} из ${articles.length}` : '0 публикаций'}</span>
   ${!preview && pages > 1 ? `<div class="pagination" aria-label="Страницы публикаций"><button data-pagination="-1" aria-label="Предыдущая страница" ${state.tablePage === 1 ? 'disabled' : ''}>←</button><span>${state.tablePage} / ${pages}</span><button data-pagination="1" aria-label="Следующая страница" ${state.tablePage === pages ? 'disabled' : ''}>→</button></div>` : ''}
  </div>
 </section>`;
}
function trend() {
 const {articles, filters} = state.corpus;
 const counts = new Map();
 for (let year = filters.from; year <= filters.to; year++) counts.set(year, 0);
 for (const article of articles) counts.set(article.year, (counts.get(article.year) || 0) + 1);
 const years = [...counts].sort(([a], [b]) => a - b);
 const max = Math.max(1, ...counts.values());
 const lastObserved = years.findLast(([, count]) => count > 0)?.[0];
 return `<section class="trend-card" aria-labelledby="trend-title">
  <h2 id="trend-title">Состав выборки по годам</h2>
  <div class="trend-scroll" tabindex="0" role="region" aria-label="Распределение по годам">
   <div class="trend-bars" role="img" style="--years:${years.length}" aria-label="${years.map(([year, count]) => `${year}: ${count}`).join(', ')}">
    ${years.map(([year, count]) => `<div class="trend-year"${year === lastObserved ? ' data-last-observed' : ''}><div class="trend-plot"><div class="trend-bar" style="height:${count / max * 100}%"><span>${count}</span></div></div><small>${year}</small></div>`).join('')}
   </div>
  </div>
  <p class="mini-note">График показывает загруженную выборку, включая статьи вне расчёта частот. Поиск отсортирован по релевантности и охватывает только часть публикаций каждого года.</p>
 </section>`;
}
function overview(summary) {
 return metrics(summary) + stageFilter() + `<div class="two-col">${frequencyChart(summary)}${stagesCard(summary)}</div>` + articleTable(true, summary);
}
function toolsPage(summary) {
 const statsByName = new Map(summary.tools.map(tool => [tool.name, tool]));
 const query = state.toolSearch.trim().toLocaleLowerCase();
 const rows = TOOLS.map(tool => ({tool, stage: stageById(studyStage(tool)), stats: statsByName.get(tool.name)}))
  .filter(({tool, stage, stats}) => (!state.stage || stage.id === state.stage) &&
   (state.toolScope === 'all' || stats) &&
   `${tool.name} ${tool.description} ${stage.name}`.toLocaleLowerCase().includes(query));

 const preferred=orderedStages(summary);
 const stageOrder=[...new Set([...preferred,...STAGES])];
 rows.sort((a, b) => {
  const nameOrder = collator.compare(a.tool.name, b.tool.name);
  if (state.toolSort === 'name') return nameOrder;
  if (state.toolSort === 'stage') return stageOrder.indexOf(a.stage) - stageOrder.indexOf(b.stage) || nameOrder;
  return (b.stats?.count || 0) - (a.stats?.count || 0) || nameOrder;
 });
 const cards = state.toolView === 'cards';
 const sources = tool => `<button class="text-button" data-tool="${esc(tool.name)}" aria-label="Публикации и цитаты для ${esc(tool.name)}">Цитаты</button>`;
 return stageFilter() + `<section class="catalog" aria-label="Каталог инструментов">
  <div class="tools-toolbar">
   <div><strong>${rows.length} из ${TOOLS.length} инструментов</strong><p>В расчёте частот ${summary.tools.length} инструментов из ${summary.eligible} статей</p></div>
   <div class="tool-views" role="group" aria-label="Представление каталога">
    <button type="button" data-tool-view="table" aria-pressed="${!cards}" aria-controls="tool-results">Таблица</button>
    <button type="button" data-tool-view="cards" aria-pressed="${cards}" aria-controls="tool-results">Карточки</button>
   </div>
  </div>
  <div class="tool-controls">
   <label class="search-small">${icon('search')}<input id="tool-search" type="search" placeholder="Название, задача или этап" aria-label="Поиск инструмента" value="${esc(state.toolSearch)}"></label>
   <select id="tool-scope" aria-label="Набор инструментов"><option value="all" ${state.toolScope === 'all' ? 'selected' : ''}>Весь словарь</option><option value="found" ${state.toolScope === 'found' ? 'selected' : ''}>В расчёте выборки</option></select>
   <select id="tool-stage" aria-label="Этап анализа"><option value="">Все этапы</option>${stageOrder.map(stage=>`<option value="${stage.id}"${state.stage===stage.id?' selected':''}>${esc(stage.name)}</option>`).join('')}</select>
   <select id="tool-sort" aria-label="Сортировка инструментов">
    ${[['frequency', 'По частоте'], ['name', 'По названию'], ['stage', 'По этапу анализа']].map(([value, label]) => `<option value="${value}" ${state.toolSort === value ? 'selected' : ''}>${label}</option>`).join('')}
   </select>
  </div>
  <div id="tool-results">
   ${!rows.length ? '<p class="empty-state">Нет инструментов по этим условиям. Измените запрос или фильтры.</p>' : cards ? `<div class="tools-grid">
    ${rows.map(({tool, stage, stats}) => `<article class="tool-card">
     <div class="tool-card-header"><h3>${esc(tool.name)}</h3><span class="numeric tool-frequency">${stats ? formatPercent(stats.percent) : '—'}</span></div>
     <p class="tool-description">${esc(tool.description)}</p>
     <div class="tool-card-footer"><span>${esc(stage.short)} · статей ${stats?.count || 0}</span>${sources(tool)}</div>
    </article>`).join('')}
   </div>` : `<div class="table-scroll" tabindex="0" role="region" aria-label="Таблица инструментов">
    <table class="tool-table">
     <colgroup><col class="tool-name-col"><col><col class="tool-stage-col"><col class="tool-number-col"><col class="tool-number-col"><col class="tool-action-col"></colgroup>
     <thead><tr><th scope="col">Инструмент</th><th scope="col">Назначение</th><th scope="col">Этап анализа</th><th scope="col" class="numeric">Статьи</th><th scope="col" class="numeric">Доля</th><th scope="col">Источники</th></tr></thead>
     <tbody>${rows.map(({tool, stage, stats}) => `<tr class="tool-card">
      <th scope="row" class="tool-name">${esc(tool.name)}</th><td class="tool-description">${esc(tool.description)}</td>
      <td>${esc(stage.name)}</td><td class="numeric">${stats?.count || 0}</td><td class="numeric">${stats ? formatPercent(stats.percent) : '—'}</td><td>${sources(tool)}</td>
     </tr>`).join('')}</tbody>
    </table>
   </div>`}
  </div>
 </section>`;
}
function userGuide() {
 return `<div class="guide-grid">
  <section aria-labelledby="guide-search">
   <h2 id="guide-search">Поиск публикаций</h2>
   <p>При первом открытии в «Обзоре выборки» виден готовый пример. Для своего запроса откройте «Параметры поиска», выберите организм, тип анализа, годы и размер выборки. Нажмите <strong>«Найти и изучить»</strong>.</p>
   <a class="text-button" href="#overview">Открыть обзор выборки</a>
  </section>
  <section aria-labelledby="guide-frequencies">
   <h2 id="guide-frequencies">Чтение графика</h2>
   <p><strong>20% · 2/10</strong> означает, что инструмент найден в двух из десяти статей, вошедших в расчёт. Нажмите на полосу, чтобы увидеть цитаты. В списке этапов можно выбрать нужный этап анализа.</p>
   <a class="text-button" href="#methodology/frequency">Как рассчитываются частоты</a>
  </section>
  <section aria-labelledby="guide-review">
   <h2 id="guide-review">Проверка статьи и цитат</h2>
   <p>Нажмите на название публикации. В карточке можно решить, включать ли статью в расчёт, и отдельно подтвердить или отклонить найденный инструмент.</p>
   <p>Фильтр <strong>«Все статьи»</strong> показывает всю выборку. <strong>«В расчёте»</strong> показывает статьи, по которым считаются проценты.</p>
   <a class="text-button" href="#articles" data-show-all-articles>Открыть публикации</a>
  </section>
  <section aria-labelledby="guide-export">
   <h2 id="guide-export">Сохранение выборки</h2>
   <p>В меню <strong>«Файлы выборки»</strong> скачайте CSV для работы с таблицей или JSON, чтобы сохранить выборку вместе с решениями по статьям и инструментам.</p>
   <p>Чтобы вернуть сохранённую выборку, выберите <strong>«Открыть сохранённый JSON»</strong> в том же меню.</p>
  </section>
 </div>`;
}
function methodology() {
 const {filters, articles, createdAt, engineVersion, query, hitCount} = state.corpus;
 const summary = currentSummary();
 const date = new Date(createdAt).toLocaleString('ru-RU', {timeZone: 'Europe/Moscow'});
 const chapters = [
  ['sources', 'Источники публикаций', `<p>Поиск через <a href="https://europepmc.org/RestfulWebService" target="_blank" rel="noopener noreferrer">Europe PMC</a> охватывает открытые записи PubMed/MEDLINE с доступным полным текстом. Организм и технологию ищем в заголовках и аннотациях. Обзоры исключаем. Если Europe PMC не отдаёт полный текст, пробуем получить ту же статью в NCBI PMC по её идентификатору PMCID.</p>
   <p>Выдачу ограничивает выбранный размер выборки. Статьи загружаются в порядке релевантности, а диапазон лет относится к первой публикации.</p>`],
  ['scope', 'Проверка объекта исследования', `<p>Для отбора проверяем заголовок, аннотацию и распознанные описания образцов. Если другой организм указан в заголовке и материалах, а искомый упомянут только как справочный, статья может быть исключена автоматически. Если программа не может уверенно определить, какие данные относятся к выбранному организму и типу анализа, статья остаётся на проверке. Пока она не включена, частоты считаются без неё. Решение можно изменить в карточке статьи.</p>`],
  ['methods', 'Извлечение разделов методов', `<p>Программа разбирает полный текст в формате JATS XML, в котором заголовки, абзацы и таблицы размечены отдельно. Она учитывает нумерованные заголовки, Methods, Materials and methods, STAR Methods и близкие варианты, включая вложенные абзацы и таблицы. Результаты, обсуждение и библиография исключаются из извлечения методов.</p>`],
  ['recognition', 'Распознавание инструментов', `<p>Словарь содержит ${TOOLS.length} инструментов и варианты написания. Правила учитывают границы слов, распространённые отрицания и контекст неоднозначных названий.</p>
   <p>Программа ищет номер версии рядом с названием инструмента. Если в статье указано несколько версий, они сохраняются отдельно. Bowtie и TopHat с явно указанной версией 2 распознаются как Bowtie2 и TopHat2.</p>`],
  ['stages', 'Классификация этапов анализа', `<p>Инструменты относятся к девяти этапам по основной функции. Для bulk RNA-seq ориентиром служит <a href="https://nf-co.re/rnaseq/latest/" target="_blank" rel="noopener noreferrer">nf-core/rnaseq</a>; для scRNA-seq — <a href="https://nf-co.re/scrnaseq/latest/" target="_blank" rel="noopener noreferrer">nf-core/scrnaseq</a> с подсчётом экспрессии по отдельным клеткам и контролем качества; для DNA — <a href="https://nf-co.re/sarek/latest/" target="_blank" rel="noopener noreferrer">nf-core/sarek</a> для поиска вариантов. Сборка генома и выявление вариантов — отдельные задачи. Список зависит от типа запроса и найденных инструментов. Trinity в bulk RNA-seq относится к количественной оценке и сборке транскриптов. UMI-tools в bulk RNA-seq учитывается как обработка прочтений после выравнивания.</p>
   <p>Программа использует заголовки разделов и текст предложений, чтобы различать типы анализа. В статье с несколькими экспериментами инструмент может быть отнесён к соседнему эксперименту. Такие совпадения стоит сверять с цитатой.</p>`],
  ['review', 'Проверка результатов', `<p>Откройте цитату и первоисточник, чтобы подтвердить или отклонить совпадение. До проверки автоматически найденные совпадения входят в предварительный расчёт. Если отклонить отдельное совпадение, оно перестанет учитываться для этого инструмента. Если исключить статью целиком, её уберут из расчёта всех частот.</p>`],
  ['evaluation', 'Оценка алгоритма', `<p>Проверили 18 полнотекстовых публикаций, по шесть на каждое направление. В 62 выбранных абзацах разделов методов предварительно разметили 162 уникальные пары «публикация — инструмент». Из 93 найденных пар 84 совпали с разметкой, 9 оказались ложными совпадениями. Пропущено 78 пар.</p>
   <div class="table-scroll method-evaluation"><table aria-label="Показатели контрольной проверки">
    <thead><tr><th scope="col">Направление</th><th scope="col">Точность</th><th scope="col">Полнота</th><th scope="col">F1</th></tr></thead>
    <tbody>
     <tr><th scope="row">DNA</th><td>100%</td><td>35,1%</td><td>51,9%</td></tr>
     <tr><th scope="row">bulk RNA-seq</th><td>84,8%</td><td>80,0%</td><td>82,4%</td></tr>
     <tr><th scope="row">scRNA-seq</th><td>87,9%</td><td>58,0%</td><td>69,9%</td></tr>
     <tr><th scope="row">Общий результат</th><td>90,3%</td><td>51,9%</td><td>65,9%</td></tr>
    </tbody>
   </table></div>
   <p>Точность показывает долю верных среди найденных пар, полнота — долю найденных среди эталонных. F1 — гармоническое среднее этих показателей.</p>
   <p>В 72 из 78 пропущенных пар инструмент или ресурс отсутствовал в справочнике. В девяти ложных совпадениях программа верно нашла название инструмента, но отнесла его к другому эксперименту. Результаты характеризуют выбранные фрагменты, а предварительная разметка требует экспертной сверки.</p>`],
  ['frequency', 'Расчёт частот', `<p class="method-formula">Частота = уникальные статьи с инструментом ÷ включённые статьи с методами × 100%</p>
   <p>Если FastQC найден в 2 из 10 включённых статей, его частота — 20%. Статьи с распознанными методами входят в расчёт даже при отсутствии совпадений. Повторное упоминание инструмента в одной статье учитывается один раз. В одной статье могут быть разные инструменты, поэтому сумма долей может превышать 100%.</p>`],
  ['limits', 'Ограничения исследования', `<p>Частоты описывают ограниченную выборку открытых публикаций. Оценка качества метода требует отдельной проверки. Если название отсутствует, использование инструмента остаётся неизвестным.</p>
   <p>Охват ограничен словарём. Параметры запуска, приложения к статьям и PDF требуют ручного просмотра. В межвидовых работах принадлежность инструмента конкретному организму также проверяется вручную.</p>`],
  ['dataset', 'Текущая выборка и хранение', `<p>${esc(filters.organism)} · ${esc(ANALYSES[filters.analysis].label)} · ${filters.from}–${filters.to}<br>Сформирована ${esc(date)} (Москва). ${isDemo() ? 'В пример вошли сохранённые статьи с лицензией CC BY 4.0.' : ''}</p>
   <dl class="method-stats">${[
    ...(isDemo() ? [] : [['Найдено', Number(hitCount).toLocaleString('ru-RU')]]), ['Отобрано записей', articles.length], ['Загружены полные тексты', summary.loaded], ['Найдены разделы методов', summary.allMethods], ['Допущены по объекту и типу анализа', summary.inScope], ['В расчёте', summary.eligible],
    ['Статьи на проверке', summary.outcomes.pending], ['Исключено вручную', summary.outcomes.manualExcluded], ['Исключено автоматически', summary.outcomes.autoExcluded], ['Методы не распознаны среди прошедших отбор', summary.outcomes.missing],
    ['Ошибки загрузки', summary.errors], ['Подтверждённые совпадения', summary.confirmedMatches], ['Совпадения без ручной проверки', summary.candidateMatches]
   ].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
   ${corpusVersion(engineVersion)!==ENGINE_VERSION?'<p>Выборку обработали по прежним правилам. Чтобы применить текущие правила, запустите поиск снова.</p>':''}
   ${query ? `<details class="method-query"><summary>Запрос к Europe PMC</summary><code>${esc(query)}</code></details>` : ''}
   <p>Выборка и проверки хранятся в браузере. CSV содержит сохранённые цитаты, контекст и статус включения. JSON сохраняет выборку и решения по статьям и инструментам. Импорт JSON восстанавливает сохранённую выборку и ручные решения. Для нового извлечения из полного текста нужен повторный поиск. Лицензия доступна в карточке статьи.</p>`]
 ];
 const section = location.hash.split('/')[1];
 return `<div class="methodology">
  <nav class="methodology-toc" aria-label="Содержание методологии"><h2>Содержание</h2>
   <ol>${chapters.map(([id, title]) => `<li><a href="#methodology/${id}"${section === id ? ' aria-current="location"' : ''}>${title}</a></li>`).join('')}</ol>
  </nav>
  <div class="methodology-copy">${chapters.map(([id, title, content]) => `<section aria-labelledby="methodology/${id}"><h2 id="methodology/${id}" tabindex="-1">${title}</h2>${content}</section>`).join('')}</div>
 </div>`;
}
function render() {
 if (!state.corpus) return;
 const [hash] = location.hash.slice(1).split('/');
 state.page = Object.hasOwn(labels, hash) ? hash : 'overview';
 if (renderedPage !== state.page) {
  $('#search-panel').open = state.page === 'overview' && !matchMedia('(max-width: 510px)').matches;
  renderedPage = state.page;
 }
 $('#page-title').textContent = labels[state.page];
 $('#page-subtitle').textContent = subtitles[state.page];
 $('#main').dataset.page = state.page;
 document.querySelectorAll('.nav-item[data-page]').forEach(link => {
  const active = link.dataset.page === state.page;
  link.classList.toggle('active', active);
  if (active) link.setAttribute('aria-current', 'page');
  else link.removeAttribute('aria-current');
 });

 const summary = currentSummary();
 collectionHeader(summary);
 const pages = {
  overview: () => overview(summary),
  articles: () => stageFilter() + articleTable(false, summary) + trend(),
  tools: () => toolsPage(summary),
  methodology,
  guide: userGuide
 };
 const previousYearScroll = $('.trend-scroll')?.scrollLeft;
 $('#page-content').innerHTML = pages[state.page]();
 const timeline = $('.trend-scroll');
 const lastYear = timeline?.querySelector('[data-last-observed]');
 if (timeline && lastYear) {
  timeline.scrollLeft = previousYearScroll ?? lastYear.getBoundingClientRect().right - timeline.getBoundingClientRect().right + 4;
 }
 hydrateIcons();
 return summary;
}
const quotePatterns=new Map(TOOLS.map(tool=>[tool.name,new RegExp('(?<![A-Za-z0-9])(?:'+tool.pattern+')(?![A-Za-z0-9])','gi')]));
function highlight(text,name){
 const pattern=quotePatterns.get(name);
 if(!pattern)return esc(text);
 let html='',offset=0;
 for(const match of text.matchAll(pattern)){
  html+=esc(text.slice(offset,match.index))+'<mark>'+esc(match[0])+'</mark>';
  offset=match.index+match[0].length;
 }
 return html+esc(text.slice(offset));
}
function quotePreview(text,name){
 if(text.length<=220)return text;
 const index=text.search(quotePatterns.get(name)||/$/);
 const from=Math.max(0,(index<0?0:index)-56);
 const to=Math.min(text.length,from+195);
 const first=from?text.indexOf(' ',from)+1:0;
 const last=to<text.length?text.lastIndexOf(' ',to):to;
 return (from?'…':'')+text.slice(first>from+20||first===0?from:first,last<to-34?to:last)+(to<text.length?'…':'');
}
function reviewControl(label, action, value, pmcid, name = '') {
 return `<button type="button" data-${action}="${value}" data-pmcid="${pmcid}"${name ? ` data-name="${esc(name)}"` : ''}>${label}</button>`;
}
const reviewLabels = {
 candidate: 'Без ручной проверки',
 confirmed: 'Подтверждено вручную',
 excluded: 'Исключено вручную'
};
const scopeLabels = {
 pending: 'Ожидает проверки объекта',
 included: 'Прошла отбор по объекту.',
 excluded: 'Статья исключена из расчёта'
};
function reviewProgress(article) {
 const counts = {candidate: 0, confirmed: 0, excluded: 0};
 for (const match of article.toolMatches) counts[reviewStatus(article, match)]++;
 return `Проверено ${counts.confirmed + counts.excluded} из ${article.toolMatches.length} инструментов · подтверждено ${counts.confirmed} · исключено ${counts.excluded} · ожидают проверки ${counts.candidate}`;
}
function evidenceFragments(article, match) {
 const groups = new Map();
 for (const [index, evidence] of match.evidence.entries()) {
  const text = evidence.paragraph || evidence.text;
  const key = text.replace(/\s+/g, ' ').trim();
  if (!groups.has(key)) groups.set(key, {text, refs: []});
  groups.get(key).refs.push({...evidence, index, id: evidenceId(article.pmcid, match.name, index)});
 }
 const score = group => 2 * Number(group.refs.some(ref => ref.version)) +
  Number(!/^…|…$/.test(group.text));
 return [...groups.values()].sort((a, b) => score(b) - score(a) || b.text.length - a.text.length);
}
function evidenceQuote(group, name) {
 const sections = new Map();
 for (const ref of group.refs) {
  const label = ref.section || 'Раздел методов';
  if (!sections.has(label)) sections.set(label, []);
  sections.get(label).push(ref);
 }
 return `<figure class="evidence-quote"><figcaption class="evidence-section">${[...sections].map(([section, refs]) =>
  `${esc(section)} · ${refs.map(ref => `<span data-evidence-id="${esc(ref.id)}" title="${esc(ref.id)}">№${ref.index + 1}</span>`).join(', ')}`
 ).join(' / ')}</figcaption><blockquote lang="en">${highlight(group.text, name)}</blockquote></figure>`;
}
function evidenceCard(article, match) {
 const groups=evidenceFragments(article,match);
 const status=reviewStatus(article,match);
 const versions=match.versions||[];
 const action=(label,value)=>reviewControl(label,'review',value,article.pmcid,match.name);
 const first=groups[0];
 const preview=first?quotePreview(first.text,match.name):'';
 return '<section class="evidence-card" data-status="'+status+'"><div class="evidence-head"><h3>'+esc(match.name)+
  (versions.length?' <small>'+esc(versions.join(', '))+'</small>':'')+'</h3><span class="evidence-stage">'+esc(stageById(studyStage(match)).name)+
  '</span><span class="review-status">'+reviewLabels[status]+'</span></div>'+
  (first?'<blockquote class="quote-preview" lang="en">'+highlight(preview,match.name)+'</blockquote>':'')+
  (first?'<details class="more-evidence"><summary><span class="when-closed">Контекст'+(groups.length>1?' · '+groups.length+' фрагментов':'')+
   '</span><span class="when-open">Свернуть контекст</span></summary>'+groups.map(group=>evidenceQuote(group,match.name)).join('')+'</details>':'')+
  '<div class="review-actions">'+action('Подтвердить','confirmed')+action('Отклонить','excluded')+action('Сбросить проверку','candidate')+'</div></section>';
}
function articleDetails(pmcid, opener) {
 const article = state.corpus.articles.find(item => item.pmcid === pmcid);
 if (!article) return;
 const a = article;
 const scope = scopeFor(a);
 const action = (label, value) => reviewControl(label, 'article-review', value, pmcid);
 const meta = [a.authors, a.year, a.journal].filter(Boolean).map(esc).join(' · ');
 $('#dialog-content').innerHTML = `<h2 id="dialog-title">${esc(a.title)}</h2>
  <p class="dialog-meta">${meta}</p>
  <div class="dialog-links">
   <a href="${a.xmlSource==='NCBI PMC'?'https://pmc.ncbi.nlm.nih.gov/articles/'+pmcid+'/':sourceUrl(a)}" target="_blank" rel="noopener noreferrer">Полный текст</a>
   <details class="source-ids"><summary>Идентификаторы</summary><div>
    <a href="${sourceUrl(a)}" target="_blank" rel="noopener noreferrer">${pmcid}</a>
    ${a.doi ? '<a href="https://doi.org/'+esc(encodeURI(a.doi))+'" target="_blank" rel="noopener noreferrer">DOI '+esc(a.doi)+'</a>' : ''}
    ${/^\d+$/.test(a.pmid) ? '<a href="https://pubmed.ncbi.nlm.nih.gov/'+a.pmid+'/" target="_blank" rel="noopener noreferrer">PMID '+a.pmid+'</a>' : ''}
   </div></details>
  </div>
  <section class="scope-review" aria-labelledby="scope-review-title">
   <h3 id="scope-review-title">Объект исследования</h3>
   <p>Искомый <strong>${esc(state.corpus.filters.organism)}</strong> · ${esc(ANALYSES[state.corpus.filters.analysis].label)}</p>
   <p>Распознанные организмы в заголовке и описании образцов — <strong>${esc(scope.organisms.join(', ')||'нет')}</strong></p>
   <p><strong data-scope-status></strong> <span data-scope-impact></span></p>
   ${scope.reasons.length ? '<p>'+esc(scope.reasons.join(' '))+'</p>' : ''}
   <div class="review-actions">${action('Включить статью', 'included')}${action('Исключить статью', 'excluded')}${action('Вернуть на проверку', 'pending')}${action('Автоматическая оценка', 'reset')}</div>
  </section>
  ${a.abstract ? '<details class="abstract-details"><summary>Аннотация</summary><p>'+esc(a.abstract)+'</p></details>' : ''}
  <section aria-labelledby="match-review-title">
   <h3 id="match-review-title">Проверка инструментов</h3>
   <p class="review-progress" role="status">${reviewProgress(a)}</p>
   ${a.error ? '<p class="dialog-description">Полный текст не удалось обработать. Откройте первоисточник.</p>' : !a.methodsFound ? '<p class="dialog-description">Раздел методов не распознан. Откройте полный текст.</p>' : ''}
   ${a.toolMatches.map(match => evidenceCard(a, match)).join('')}
   ${a.methodsFound && !a.toolMatches.length ? '<p class="empty-state">В распознанных методах нет подходящих названий из текущего словаря.</p>' : ''}
  </section>
  <p class="license-note">Поиск через Europe PMC. ${a.xmlSource ? `Полный текст из ${esc(a.xmlSource)}. ` : ''}${esc(a.license || 'Условия использования и лицензия указаны в полном тексте статьи.')}</p>`;
 updateScopeReview(a);
 showDialog('article', pmcid, opener);
}
function toolReviewSummary(name, summary) {
 const tool = summary.tools.find(item => item.name === name);
 return `В расчёте ${tool?.count || 0} из ${summary.eligible} статей (${formatPercent(tool?.percent || 0)}). Подтверждено вручную — ${tool?.confirmed || 0}, без ручной проверки — ${(tool?.count || 0) - (tool?.confirmed || 0)}.`;
}
function toolDetails(name, opener) {
 const tool = TOOLS.find(item => item.name === name);
 if (!tool) return;
 const summary = currentSummary();
 const eligible = new Set(summary.eligibleIds);
 const articles = state.corpus.articles.filter(a => eligible.has(a.pmcid) && a.toolMatches.some(match => match.name === name));
 $('#dialog-content').innerHTML = `<h2 id="dialog-title">${esc(name)}</h2><span class="tag">${esc(stageById(studyStage(tool)).name)}</span>
  <p class="dialog-description">${esc(tool.description)}.</p>
  <p class="review-progress" role="status">${toolReviewSummary(name, summary)}</p>
  ${articles.length ? `<p class="mini-note">Показаны цитаты из статей, участвующих в расчёте. Исключённые совпадения доступны для повторной проверки.</p>
   ${articles.map(a => `<section class="tool-modal-article"><h3>${esc(a.title)}</h3>
    <a href="${sourceUrl(a)}" target="_blank" rel="noopener noreferrer">${a.pmcid} · ${a.year} · открыть первоисточник ↗</a>
    ${evidenceCard(a, a.toolMatches.find(match => match.name === name))}</section>`).join('')}` :
   '<div class="empty-state"><h3>В статьях расчёта совпадений нет</h3><p>Инструмент есть в словаре.</p></div>'}`;
 showDialog('tool', name, opener);
}
function updateReviewCard(card, status) {
 card.dataset.status = status;
 card.querySelector('.review-status').textContent = reviewLabels[status];
 for (const button of card.querySelectorAll('[data-review]')) {
  button.setAttribute('aria-pressed', String(button.dataset.review === status));
  if (button.dataset.review === 'candidate') {
   if (status === 'candidate' && button === document.activeElement) card.querySelector('[data-review="confirmed"]').focus({preventScroll: true});
   button.hidden = status === 'candidate';
  }
 }
}
function updateScopeReview(article) {
 const scope = scopeFor(article);
 $('[data-scope-status]').textContent = scopeLabels[scope.status];
 $('[data-scope-impact]').textContent = scope.status !== 'included'
  ? '' : hasUsableMethods(article) ? 'Входит в расчёт частот.' : 'В расчёте нет, методы недоступны.';
 const action = state.articleReviews[article.pmcid] || 'reset';
 for (const button of $('#detail-dialog').querySelectorAll('[data-article-review]')) {
  button.setAttribute('aria-pressed', String(button.dataset.articleReview === action));
 }
}
function showDialog(type, key, opener) {
 const dialog = $('#detail-dialog');
 state.modal = {type, key, opener};
 for (const card of dialog.querySelectorAll('.evidence-card')) updateReviewCard(card, card.dataset.status);
 $('#dialog-feedback').textContent = '';
 dialog.showModal();
 document.body.classList.add('no-scroll');
 dialog.scrollTop = 0;
}
function closeDialog() {
 if ($('#detail-dialog').open) $('#detail-dialog').close();
}

function retainReviews(filters,articles){
 const prior=state.corpus;
 const sameScope=prior?.filters.organism.toLowerCase()===filters.organism.toLowerCase()&&prior.filters.analysis===filters.analysis;
 const reviews={},articleReviews={};
 if(!sameScope)return {reviews,articleReviews};
 const previousArticles=new Map(prior.articles.map(article=>[article.pmcid,article]));
 for(const article of articles){
  if(state.articleReviews[article.pmcid])articleReviews[article.pmcid]=state.articleReviews[article.pmcid];
  const old=previousArticles.get(article.pmcid);
  if(!old)continue;
  for(const match of article.toolMatches){
   const key=article.pmcid+'|'+match.name, previous=old.toolMatches.find(item=>item.name===match.name);
   if(!previous)continue;
   const oldStatus=state.reviews[key]||previous.status;
   if(oldStatus==='candidate')continue;
   const previousEvidence=new Set(previous.evidence.map(e=>e.section+'|'+e.text));
   const sameEvidence=match.evidence.length===previous.evidence.length&&match.evidence.every(e=>previousEvidence.has(e.section+'|'+e.text));
   if(sameEvidence)reviews[key]=oldStatus;
  }
 }
 return {reviews,articleReviews};
}
async function runSearch(event){
 event.preventDefault();
 if(state.busy)return;
 let filters;
 try{filters=formFilters();buildQuery(filters);}catch(error){notice(error.message);return;}
 notice('');
 state.controller=new AbortController();
 const signal=state.controller.signal;
 const diagnostics=new URLSearchParams(location.search).has('diagnostics')?{}:undefined;
 const start=performance.now();
 setBusy(true);
 setProgress('Поиск публикаций в Europe PMC');
 try{
  const found=await searchArticles(filters,signal,diagnostics);
  const total=found.results.length,articles=new Array(total);
  let next=0,done=0;
  setProgress('Загрузка и анализ полных текстов · 0 из '+total,0,total);
  await Promise.all(Array.from({length:Math.min(3,total)},async()=>{
   while(next<total){
    signal.throwIfAborted();
    const index=next++;
    articles[index]=await analyzeArticle(found.results[index],signal,globalThis.DOMParser,filters,diagnostics);
    signal.throwIfAborted();
    done++;
    setProgress('Загрузка и анализ полных текстов · '+done+' из '+total,done,total);
    if(done%5===0)await (globalThis.scheduler?.yield?.()||new Promise(resolve=>setTimeout(resolve,0)));
   }
  }));
  signal.throwIfAborted();
  if(total&&articles.every(article=>article.error))throw new Error('Полные тексты недоступны.');
  setProgress('Формирование статистики · '+done+' из '+total,done,total);
  $('#cancel-btn').disabled=true;
  const {reviews,articleReviews}=retainReviews(filters,articles);
  closeDialog();
  installCorpus({schemaVersion:1,engineVersion:ENGINE_VERSION,createdAt:new Date().toISOString(),source:'Europe PMC REST API',filters,query:found.query,hitCount:found.hitCount,attemptedCount:total,selection:found.rejected,articles},reviews,articleReviews);
  let phase=performance.now();
  await save();
  if(diagnostics){diagnostics.save=performance.now()-phase;phase=performance.now();}
  currentSummary();
  if(diagnostics){diagnostics.statistics=performance.now()-phase;phase=performance.now();}
  render();
  if(diagnostics){
   diagnostics.render=performance.now()-phase;
   if(!document.hidden){const startPaint=performance.now();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));diagnostics.paint=performance.now()-startPaint;}
   diagnostics.total=performance.now()-start;
   window.dispatchEvent(new CustomEvent('method-atlas:diagnostics',{detail:diagnostics}));
  }
  if(found.hitCount===0)notice('Публикации с такими условиями не найдены.');
  else if(!total)notice('В результатах нет записей с подходящим годом и доступным PMCID.');
 }catch(error){
  notice(signal.aborted?'Поиск остановлен. Предыдущая выборка сохранена.':'Не удалось завершить поиск. Предыдущая выборка сохранена. Повторите позже.');
  if(diagnostics)window.dispatchEvent(new CustomEvent('method-atlas:diagnostics',{detail:{...diagnostics,error:error.message,total:performance.now()-start}}));
 }finally{state.controller=null;setBusy(false);}
}
function download(type){if(!state.corpus){toast('Сначала откройте выборку');return;}const corpus={...state.corpus,reviews:state.reviews,articleReviews:state.articleReviews};const contents=type==='json'?JSON.stringify(corpus,null,2):makeCsv(corpus.articles,state.reviews,summaryOptions());const url=URL.createObjectURL(new Blob([contents],{type:type==='json'?'application/json;charset=utf-8':'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());a.download=`method-atlas-${corpus.filters.organism.replace(/\s+/g,'-')}-${corpus.filters.analysis}-${date}.${type}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('#export-menu').hidden=true;toast(type==='csv'?'CSV со всеми сохранёнными цитатами выгружен':'Выборка и проверки сохранены в JSON');}
async function loadSeed(){
 const response=await fetch('./data/seed.json');
 if(!response.ok)throw new Error('Не удалось загрузить пример выборки');
 const parsed=validateCorpus(await response.json());
 closeDialog();
 installCorpus(parsed.corpus,parsed.reviews,parsed.articleReviews);
 render();
}
$('#search-form').addEventListener('submit',runSearch);
$('#search-form').addEventListener('input', updateSearchDraft);
$('#search-form').addEventListener('change', updateSearchDraft);
$('#organism').addEventListener('change',()=>{$('#custom-organism-field').hidden=$('#organism').value!=='custom';$('#custom-organism').required=$('#organism').value==='custom';if($('#organism').value==='custom')$('#custom-organism').focus();});
$('#cancel-btn').addEventListener('click',()=>{
 if(!state.controller)return;
 state.controller.abort();
 $('#cancel-btn').disabled=true;
 $('#progress-text').textContent='Останавливаем поиск';
});
$('#close-dialog').addEventListener('click',closeDialog);
$('#detail-dialog').addEventListener('close', () => {
 if ($('#detail-dialog').open) return;
 document.body.classList.remove('no-scroll');
 const modal = state.modal;
 state.modal = null;
 if (!modal?.opener) return;
 const replacement = $(`button[data-${modal.type}="${CSS.escape(modal.key)}"]`);
 const fallback = $(modal.type === 'article' ? '#article-search' : '#tool-search') || $('#page-title');
 (modal.opener.isConnected ? modal.opener : replacement || fallback).focus({preventScroll: true});
});
$('#detail-dialog').addEventListener('click',e=>{if(e.target===$('#detail-dialog')){const r=$('#detail-dialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog();}});
function setExportOpen(open) {
 $('#export-menu').hidden = !open;
 $('#export-btn').setAttribute('aria-expanded', String(open));
}

$('#export-btn').addEventListener('click', () => setExportOpen($('#export-menu').hidden));
document.addEventListener('keydown', event => {
 if (event.key === 'Escape' && !$('#export-menu').hidden) {
  setExportOpen(false);
  $('#export-btn').focus();
 }
});
document.addEventListener('click', event => {
 const button = event.target.closest('button');
 if (!event.target.closest('.heading-actions')) setExportOpen(false);
 if (!button) return;

 if (button.dataset.export) {
  download(button.dataset.export);
  setExportOpen(false);
  $('#export-btn').focus();
 }
 if (button.dataset.article) articleDetails(button.dataset.article, button);
 if (button.dataset.tool) toolDetails(button.dataset.tool, button);
 if (button.dataset.toolView) {
  state.toolView = button.dataset.toolView;
  render();
  $(`[data-tool-view="${state.toolView}"]`)?.focus({preventScroll: true});
 }
 if (button.dataset.stage) {
  const stage = button.dataset.stage;
  state.stage = state.stage === stage ? '' : stage;
  state.tablePage = 1;
  render();
  $(`[data-stage="${CSS.escape(stage)}"]`)?.focus({preventScroll: true});
 }
 if (button.hasAttribute('data-clear-stage')) {
  const previousStage = state.stage;
  state.stage = '';
  state.tablePage = 1;
  render();
  ($(`[data-stage="${CSS.escape(previousStage)}"]`) || $('#tool-search') || $('#article-search'))?.focus();
 }
 if (button.dataset.pagination) {
  const direction = button.dataset.pagination;
  state.tablePage += Number(direction);
  render();
  ($(`[data-pagination="${direction}"]:not(:disabled)`) || $('[data-pagination]:not(:disabled)'))?.focus({preventScroll: true});
 }
 if (button.dataset.review || button.dataset.articleReview) {
  const {pmcid, name, review, articleReview} = button.dataset;
  const modal = state.modal;
  const article = state.corpus.articles.find(item => item.pmcid === pmcid);
  if (!article || !modal || !$('#detail-dialog').open) return;
  button.focus({preventScroll: true});
  if (review) {
   if (!Object.hasOwn(reviewLabels, review) || !article.toolMatches.some(match => match.name === name)) return;
   state.reviews[`${pmcid}|${name}`] = review;
   updateReviewCard(button.closest('.evidence-card'), review);
  } else {
   if (modal.type !== 'article' || modal.key !== pmcid) return;
   if (articleReview === 'reset') delete state.articleReviews[pmcid];
   else if (Object.hasOwn(scopeLabels, articleReview)) state.articleReviews[pmcid] = articleReview;
   else return;
   scopeCache.delete(article);
   updateScopeReview(article);
  }
  invalidateSummary(article);
  if (articleReview && state.articleFilter === 'pending' && currentSummary().outcomes.pending === 0) {
   resetArticleFilters();
  }
  const persisted = save();
  const summary = render();
  $('#detail-dialog .review-progress').textContent = modal.type === 'article'
   ? reviewProgress(article) : toolReviewSummary(modal.key, summary);
  void persisted.then(ok=>{
   if(state.modal===modal)$('#dialog-feedback').textContent=ok?'':'Изменения пока только в этом сеансе. Выгрузите JSON.';
  });
 }
});
document.addEventListener('input',event=>{if(event.target.id==='article-search'||event.target.id==='tool-search'){const id=event.target.id;const caret=event.target.selectionStart;state[id==='article-search'?'articleSearch':'toolSearch']=event.target.value;state.tablePage=1;render();const input=$('#'+id);input.focus();input.setSelectionRange(caret,caret);}});
$('#reset-btn').addEventListener('click',async()=>{
 if(state.busy)return;
 notice('');
 setBusy(true);
 setProgress('Открываем пример');
 try{await loadSeed();await save();}catch(error){notice(error.message);}finally{setBusy(false);}
});
$('#import-btn').addEventListener('click', () => {
 setExportOpen(false);
 $('#export-btn').focus();
 $('#import-file').click();
});
$('#import-file').addEventListener('change',async e=>{const file=e.target.files[0];if(!file||state.busy)return;try{if(file.size>50*1024*1024)throw new Error('Файл должен быть меньше 50 МБ');const parsed=validateCorpus(JSON.parse(await file.text()));closeDialog();installCorpus(parsed.corpus,parsed.reviews,parsed.articleReviews);save();render();notice('');}catch(error){notice(`Не удалось открыть файл: ${error.message}`);}finally{e.target.value='';}});

const displayControls = new Map([
 ['scope-filter', 'articleFilter'], ['article-sort', 'articleSort'],
 ['tool-scope', 'toolScope'], ['tool-sort', 'toolSort'], ['tool-stage', 'stage']
]);
document.addEventListener('change', event => {
 const {id, value} = event.target;
 const key = displayControls.get(id);
 if (!key) return;
 state[key] = value;
 if (key.startsWith('article') || key==='stage') state.tablePage = 1;
 render();
 document.getElementById(id)?.focus({preventScroll: true});
});
document.addEventListener('click', event => {
 const control = event.target.closest('[data-show-all-articles], [data-show-pending]');
 if (!control || !state.corpus || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
 event.preventDefault();
 resetArticleFilters(control.hasAttribute('data-show-pending') ? 'pending' : 'all');
 if (location.hash === '#articles') {
  render();
  $('#scope-filter')?.focus({preventScroll: true});
 } else {
  location.hash = 'articles';
 }
});
$('.skip').addEventListener('click', event => {
 event.preventDefault();
 $('#main').focus();
 $('#main').scrollIntoView();
});
function focusMethodologySection() {
 const heading = document.getElementById(location.hash.slice(1));
 if (!heading?.matches('.methodology-copy h2')) return false;
 heading.scrollIntoView({block: 'start'});
 heading.focus({preventScroll: true});
 return true;
}
window.addEventListener('hashchange', () => {
 state.tablePage = 1;
 render();
 if (focusMethodologySection()) return;
 window.scrollTo(0, 0);
 $('#page-title').focus({preventScroll: true});
});
hydrateIcons();
setBusy(true);
setProgress('Открываем сохранённую выборку');
try{let restored=false;try{const saved=await readSnapshot();if(saved){const parsed=validateCorpus(JSON.parse(saved));installCorpus(parsed.corpus,parsed.reviews,parsed.articleReviews);render();restored=true;}}catch{}if(!restored)await loadSeed();}catch(error){$('#page-content').innerHTML=`<div class="empty-state"><h3>Выборку пока не удалось открыть</h3><p>${esc(error.message)}. Запустите поиск через параметры выше.</p></div>`;$('#collection-name').textContent='Новая выборка';}finally{setBusy(false);}
focusMethodologySection();
