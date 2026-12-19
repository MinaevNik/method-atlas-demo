# Method Atlas

[![Tests](https://github.com/MinaevNik/method-atlas-demo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MinaevNik/method-atlas-demo/actions/workflows/ci.yml) [![Version](https://img.shields.io/github/package-json/v/MinaevNik/method-atlas-demo?color=15786d&label=version)](https://github.com/MinaevNik/method-atlas-demo/releases)

**[Открыть приложение](https://minaevnik.github.io/method-atlas-demo/)** · [Руководство](https://minaevnik.github.io/method-atlas-demo/#guide) · [English](README.en.md)

Какие программы авторы использовали для выравнивания прочтений и где это сказано в статье? Method Atlas находит упоминания программ в разделах методов, группирует их по этапам анализа и показывает цитаты из первоисточников.

![Обзор выборки из трёх публикаций об арабидопсисе](docs/overview.png)

## От диаграммы к первоисточнику

1. Откройте стартовую выборку из трёх работ об *Arabidopsis thaliana*. Для нового поиска выберите организм, годы и тип анализа — ДНК, bulk RNA-seq или scRNA-seq.
2. На вкладке **Инструменты** выберите программу. Сверьте название и версию с цитатой, затем подтвердите или отклоните совпадение.
3. Выгрузите CSV для работы с таблицей или сохраните JSON, чтобы позже восстановить выборку вместе с решениями.

![Список инструментов по этапам анализа](docs/tools.png)

<details>
<summary>Публикации и распределение по годам</summary>

![Таблица статей и график по годам](docs/articles.png)

</details>

## Как устроено приложение

Браузер запрашивает метаданные и полные тексты у [Europe PMC](https://europepmc.org/RestfulWebService). При сбое загрузки XML для доступной открытой статьи приложение может получить тот же документ по PMCID через [NCBI PMC](https://www.ncbi.nlm.nih.gov/books/NBK25501/). Сервер раздаёт статические файлы. Обработка и хранение выборки происходят в браузере.

```mermaid
flowchart TD
    A[Europe PMC] --> B[JATS XML]
    C[NCBI PMC] -. fallback .-> B
    B --> D[pipeline.js]
    E[catalog.js] --> D
    D --> F[app.js]
    G[seed.json] --> F
    H[JSON] --> I[corpus.js]
    I --> F
    F <--> J[storage.js]
    F --> K[CSV / JSON]
```

[Движок](dist/pipeline.js) сопоставляет текст со [справочником](dist/catalog.js) из 96 программ и учитывает контекст. Например, упоминание гена STAR или фраза «FastQC was not used» сами по себе не подтверждают использование программы. Этапы анализа опираются на [nf-core](https://nf-co.re/pipelines/).

## Как читать результаты

Частота показывает долю допущенных публикаций с распознанными методами, где встретился инструмент. Каждая работа учитывается для него один раз. По этой доле нельзя судить об эффективности программ.

Предварительная проверка охватила 62 абзаца из 18 работ. Из 162 эталонных пар алгоритм нашёл 84, пропустил 78 и добавил 9 ложных совпадений.

| Точность | Полнота | F1 |
|---:|---:|---:|
| 90,3% | 51,9% | 65,9% |

Полнота для bulk RNA-seq составила 80%. Справочник ограничивает охват, а в смешанных исследованиях возможны ошибки привязки к этапам. Для проверки откройте цитату в оригинале.

## Локальный запуск

В корне репозитория с Node.js 24 или новее выполните следующие команды. Установка зависимостей не требуется.

```sh
npm test
npm start
```

[http://127.0.0.1:4177](http://127.0.0.1:4177) · [Tests](tests/engine.test.mjs)

### Docker

```sh
docker build -t method-atlas .
docker run --rm -p 127.0.0.1:8080:8080 method-atlas
```

[http://127.0.0.1:8080](http://127.0.0.1:8080)

Для поиска новых публикаций браузеру нужен доступ к внешним API. Стартовый пример включён в поставку.

## Источники стартовой выборки

Фрагменты методов взяты из трёх открытых работ по лицензии [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). При извлечении нормализованы пробелы и ссылки на литературу.

- Coxe и соавт. Benchmarking RNA-Seq Aligners at Base-Level and Junction Base-Level Resolution Using the Arabidopsis thaliana Genome. [PMC10935055](https://pmc.ncbi.nlm.nih.gov/articles/PMC10935055/)
- Markel, Waldburger и Shih. Expression of a mammalian RNA demethylase increases flower number and floral stem branching in Arabidopsis thaliana. [PMC11636547](https://pmc.ncbi.nlm.nih.gov/articles/PMC11636547/)
- Soto-Cardinault, Childs и Góngora-Castillo. Network Analysis of Publicly Available RNA-seq Provides Insights into the Molecular Mechanisms of Plant Defense against Multiple Fungal Pathogens in Arabidopsis thaliana. [PMC10743233](https://pmc.ncbi.nlm.nih.gov/articles/PMC10743233/)
