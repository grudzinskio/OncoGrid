# Defibrillating Databricks

# Project 3: Population Health Management Intelligence 

## Data:
John Snow Labs - Cancer Statistics Data Package (Create login here and you can see dataset available for download) 
Additional Dataset: Kaggle - US Cancer Analysis 

## Project Description: 
Health systems need reliable insights to plan cancer screening, treatment capacity, and prevention programs, but population‑level data is complex, fragmented, and hard to turn into actionable insights. Build an AI‑powered Population Health System that uses AI models to track the prevalence and geographical distribution of diseases to evaluate geographic patterns, and provides clear, scenario‑based recommendations. This helps public‑health teams, hospital planners, and policymakers proactively allocate resources and prepare for emerging health burdens. 

## Our App:
An AI-powered Population Health Management Intelligence system that tracks cancer prevalence and geographic distribution to help public health teams, hospital planners, and policymakers proactively allocate resources. Built on Databricks as part of the MSOE AI Club Innovation Labs Spring 2026 with Persistent Systems.

Not a clinical tool. The recommendations are for planning and resource allocation, not diagnosis.

Main Purposes:
1. Geographic Information — Identify geographic hotspots and patterns in cancer distribution, utilizes clustering states
2. Trend forecasting — Predict future cancer incidence rates based on historical trends                                       
3. Resource allocation — Scenario-based recommendations for where to allocate healthcare resources


## Project Structure

```
├── app/
│   ├── backend/          # Backend API
│   └── frontend/         # Frontend UI
├── notebooks/
│   └── EDA.ipynb         # Exploratory data analysis
├── .env.example          # Environment variable template
├── pyproject.toml        # Project config and dependencies
└── uv.lock               # Locked dependency versions
```

## Getting Started

### 1. Install uv

```bash
pip install uv
```

### 2. Clone and install dependencies

If you already have this repo cloned locally, skip the `git clone` step and run `uv sync` in the repo root.

```bash
git clone https://github.com/MAIC-Innovation-Labs/2025-2026-persistent-systems-innovation-lab-defibrillating-databricks.git
cd 2025-2026-persistent-systems-innovation-lab-defibrillating-databricks
```
```bash
uv sync
```

This creates a `.venv`, installs Python 3.12, and installs all dependencies.

### 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` with your Databricks credentials.

### 4. Run a script

To start the backend API:

```bash
uv run app/backend/main.py
```

If you also want the frontend, see `app/README.md`.

### 5. Add a new dependency

```bash
uv add <package>
```

## Data

- [John Snow Labs - Cancer Statistics Data Package](https://www.johnsnowlabs.com/marketplace/cancer-statistics-data-package/)
- [Kaggle - US Cancer Analysis](https://www.kaggle.com/)

## Databricks Pipeline + Agent Runbook

- See [DATABRICKS_AGENT_RUNBOOK.md](DATABRICKS_AGENT_RUNBOOK.md) for:
  - why Databricks notebook `.py` files look unusual locally
  - exact notebook run order (`01 -> 05`)
  - what the current OncoGrid agent does
  - recommended upgrade path to production RAG
