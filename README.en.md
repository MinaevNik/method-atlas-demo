# Method Atlas

[![Tests](https://github.com/MinaevNik/method-atlas-demo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MinaevNik/method-atlas-demo/actions/workflows/ci.yml) [![Version](https://img.shields.io/github/package-json/v/MinaevNik/method-atlas-demo?color=15786d&label=version)](https://github.com/MinaevNik/method-atlas-demo/releases)

**[Open app](https://minaevnik.github.io/method-atlas-demo/)** · [User guide](https://minaevnik.github.io/method-atlas-demo/#guide) · [Русский](README.md)

Which tools did the authors use to align reads, and where do they say so? Method Atlas searches the methods sections of open plant genomics papers, groups software by analysis stage and links each match to a source passage.

![Overview of three Arabidopsis papers](docs/overview.png)

## From chart to evidence

1. Explore the three bundled *Arabidopsis thaliana* papers or start a search by organism, year range and analysis type (DNA, bulk RNA-seq or scRNA-seq).
2. Open **Инструменты** (Tools) in the Russian interface. Choose a tool, read the passage, check the version and accept or reject the match.
3. Export CSV for a spreadsheet or save JSON to restore the collection and review decisions later.

![Tools grouped by analysis stage](docs/tools.png)

<details>
<summary>Browse papers and publication years</summary>

![Publication list and year chart](docs/articles.png)

</details>

## Architecture

The browser fetches metadata and full text from [Europe PMC](https://europepmc.org/RestfulWebService). If XML retrieval fails for an eligible open article, it can request the same PMCID from [NCBI PMC](https://www.ncbi.nlm.nih.gov/books/NBK25501/). The server only serves static files. Processing and storage stay in the browser.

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

The [engine](dist/pipeline.js) matches text against a [catalog](dist/catalog.js) of 96 tools and checks context. A reference to the STAR gene or the phrase “FastQC was not used” alone does not establish software use. Analysis stages follow [nf-core](https://nf-co.re/pipelines/) conventions.

## Reading the results

Frequency is the share of eligible papers with recognized methods that mention a tool. Each paper counts once per tool. Frequency does not measure performance.

A preliminary review of 62 paragraphs from 18 papers found 84 of 162 reference pairs, with 78 missed pairs and 9 false positives.

| Precision | Recall | F1 |
|---:|---:|---:|
| 90.3% | 51.9% | 65.9% |

Recall was 80% for bulk RNA-seq. The catalog limits coverage and mixed studies can lead to incorrect stage assignments. Check the source passage before relying on a match.

## Run locally

From the repository root, use Node.js 24 or later. No package installation is required.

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

Live searches require browser access to the external APIs. The example collection ships with the app.

## Example collection credits

Methods excerpts come from three open articles under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Whitespace and citation references were normalized during extraction.

- Coxe et al. Benchmarking RNA-Seq Aligners at Base-Level and Junction Base-Level Resolution Using the Arabidopsis thaliana Genome. [PMC10935055](https://pmc.ncbi.nlm.nih.gov/articles/PMC10935055/)
- Markel, Waldburger and Shih. Expression of a mammalian RNA demethylase increases flower number and floral stem branching in Arabidopsis thaliana. [PMC11636547](https://pmc.ncbi.nlm.nih.gov/articles/PMC11636547/)
- Soto-Cardinault, Childs and Góngora-Castillo. Network Analysis of Publicly Available RNA-seq Provides Insights into the Molecular Mechanisms of Plant Defense against Multiple Fungal Pathogens in Arabidopsis thaliana. [PMC10743233](https://pmc.ncbi.nlm.nih.gov/articles/PMC10743233/)
