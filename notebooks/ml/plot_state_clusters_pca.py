"""
Quick PCA state-cluster scatter plot from Unity Catalog tables.

Designed to run inside Databricks (needs a `spark` session).

Reads:
  - defibrillating_databricks.cancer_data.feature_matrix_by_state
  - defibrillating_databricks.cancer_data.state_cluster_assignments (optional; used for labels)

Outputs:
  - Displays plot inline (Databricks notebook)
  - Saves PNG to DBFS for quick download/share
"""

from __future__ import annotations

from datetime import datetime
from pathlib import PurePosixPath

import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
import numpy as np
import pandas as pd
from sklearn.decomposition import PCA
from sklearn.preprocessing import StandardScaler


CATALOG = "defibrillating_databricks"
SCHEMA = "cancer_data"

# Where the image will be written (DBFS path). You can copy/download from FileStore.
DEFAULT_OUT_DBFS = "dbfs:/FileStore/oncogrid/state_clusters_pca.png"


def _try_load_cluster_labels(spark) -> pd.DataFrame | None:
    """
    Try to load cluster labels from `state_cluster_assignments`.
    Returns a pandas DataFrame with columns: state, cluster_id (or cluster).
    """
    try:
        sdf = spark.table(f"{CATALOG}.{SCHEMA}.state_cluster_assignments")
    except Exception:
        return None

    pdf = sdf.select("*").toPandas()
    if pdf.empty:
        return None

    # Normalize expected label column name.
    if "cluster_id" in pdf.columns:
        label_col = "cluster_id"
    elif "cluster" in pdf.columns:
        label_col = "cluster"
    else:
        return None

    cols = ["state", label_col]
    return pdf[cols].rename(columns={label_col: "cluster_id"})


def plot_state_clusters_pca(
    spark,
    out_dbfs_path: str = DEFAULT_OUT_DBFS,
    annotate: bool = True,
    label_mode: str = "all",
    max_labels_per_cluster: int = 8,
) -> str:
    """
    Builds a 2D PCA projection scatter plot for the state feature matrix.

    If `state_cluster_assignments` exists, uses its cluster labels for colors.
    Otherwise, colors all points the same (still useful for a PCA map).

    Returns the DBFS path written.
    """
    feature_pdf = spark.table(f"{CATALOG}.{SCHEMA}.feature_matrix_by_state").toPandas()
    if feature_pdf.empty:
        raise ValueError("feature_matrix_by_state is empty; nothing to plot.")

    states = feature_pdf["state"].astype(str).values
    X = feature_pdf.drop(columns=["state"]).fillna(0).values
    feature_names = list(feature_pdf.drop(columns=["state"]).columns)

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    pca = PCA(n_components=2, random_state=42)
    X_pca = pca.fit_transform(X_scaled)

    labels_pdf = _try_load_cluster_labels(spark)
    labels = None
    n_clusters = None
    if labels_pdf is not None:
        merged = pd.DataFrame({"state": states}).merge(labels_pdf, on="state", how="left")
        if merged["cluster_id"].notna().any():
            # Fill missing labels (if any) with -1 so plot still renders.
            labels = merged["cluster_id"].fillna(-1).astype(int).values
            n_clusters = len(set(labels)) - (1 if -1 in set(labels) else 0)

    # --- Aesthetics: match slide-like dark theme
    bg = "#0f172a"  # slate/navy (Tailwind slate-900)
    fg = "#e5e7eb"  # light text (Tailwind gray-200)
    grid = "#334155"  # slate-700

    # Cluster palette (mint + bright blue + warm accent), loops if k > len(palette)
    palette = ["#34d399", "#60a5fa", "#f59e0b", "#a78bfa", "#fb7185"]

    fig, ax = plt.subplots(figsize=(12, 8))
    fig.patch.set_facecolor(bg)
    ax.set_facecolor(bg)

    # Points
    if labels is None:
        point_colors = ["#60a5fa"] * len(states)
        used_clusters: list[int] = []
    else:
        used_clusters = sorted([c for c in set(labels) if c != -1])
        point_colors = [
            (palette[l % len(palette)] if l != -1 else "#94a3b8")  # slate-400 for unknown
            for l in labels
        ]

    ax.scatter(
        X_pca[:, 0],
        X_pca[:, 1],
        s=90,
        alpha=0.9,
        c=point_colors,
        edgecolors="#0b1220",
        linewidths=0.8,
    )

    # Discrete legend (categorical, not a colorbar)
    if labels is not None and used_clusters:
        handles = [
            Line2D(
                [0],
                [0],
                marker="o",
                color="none",
                label=f"Cluster {c}",
                markerfacecolor=palette[c % len(palette)],
                markeredgecolor="#0b1220",
                markersize=10,
            )
            for c in used_clusters
        ]
        ax.legend(
            handles=handles,
            loc="upper left",
            frameon=True,
            facecolor=bg,
            edgecolor=grid,
            labelcolor=fg,
            fontsize=10,
        )

    # Labels: show all states by default; use adjustText to reduce overlap when available.
    if annotate:
        texts = []

        def _indices_to_label() -> list[int]:
            if labels is None:
                # No clusters available: label a small, readable subset by distance from PCA center.
                center = X_pca.mean(axis=0, keepdims=True)
                d = np.linalg.norm(X_pca - center, axis=1)
                n = min(len(states), max_labels_per_cluster * 3)
                return list(np.argsort(d)[::-1][:n])

            idxs: list[int] = []
            for c in used_clusters:
                cluster_idx = np.where(labels == c)[0]
                if cluster_idx.size == 0:
                    continue
                center = X_pca[cluster_idx].mean(axis=0, keepdims=True)
                d = np.linalg.norm(X_pca[cluster_idx] - center, axis=1)
                take = min(max_labels_per_cluster, cluster_idx.size)
                chosen = cluster_idx[np.argsort(d)[::-1][:take]]
                idxs.extend(chosen.tolist())
            # Stable order (left-to-right) improves readability
            idxs = sorted(set(idxs), key=lambda i: X_pca[i, 0])
            return idxs

        chosen_idxs = list(range(len(states))) if label_mode == "all" else _indices_to_label()
        for i in chosen_idxs:
            texts.append(
                ax.annotate(
                    states[i],
                    (X_pca[i, 0], X_pca[i, 1]),
                    xytext=(5, 5),  # pixels/points offset: right + up
                    textcoords="offset points",
                    fontsize=8,
                    color=fg,
                    alpha=0.9,
                    ha="left",
                    va="bottom",
                )
            )

        # "auto" tries adjustText if installed; "adjust" forces it; "sparse" never uses it.
        use_adjust = label_mode in ("auto", "adjust")
        if use_adjust:
            try:
                from adjustText import adjust_text  # type: ignore

                adjust_text(
                    texts,
                    ax=ax,
                    expand_points=(1.2, 1.3),
                    expand_text=(1.05, 1.15),
                    force_points=(0.1, 0.2),
                    force_text=(0.2, 0.4),
                    arrowprops=dict(arrowstyle="-", color=grid, lw=0.6, alpha=0.8),
                )
            except Exception:
                # If adjustText isn't available, we still get the sparse labeling fallback above.
                pass

    ax.set_xlabel(f"PC1 ({pca.explained_variance_ratio_[0]:.1%} variance)", color=fg)
    ax.set_ylabel(f"PC2 ({pca.explained_variance_ratio_[1]:.1%} variance)", color=fg)
    ax.tick_params(colors=fg)
    for spine in ax.spines.values():
        spine.set_color(grid)
    ax.grid(True, color=grid, alpha=0.35, linewidth=0.8)

    title_suffix = f"(k={n_clusters}) " if n_clusters is not None else ""
    ax.set_title(f"State Clusters {title_suffix}— PCA Projection", color=fg, fontsize=14, pad=14)

    plt.tight_layout()

    # Write to DBFS. Matplotlib can't write directly to dbfs:/, so map it to /dbfs/...
    out_dbfs_path = out_dbfs_path.strip()
    if not out_dbfs_path.startswith("dbfs:/"):
        raise ValueError(f"out_dbfs_path must start with 'dbfs:/'. Got: {out_dbfs_path}")
    out_local_path = str(PurePosixPath("/dbfs") / out_dbfs_path.replace("dbfs:/", ""))

    # Ensure directory exists (on driver filesystem)
    import os

    os.makedirs(os.path.dirname(out_local_path), exist_ok=True)
    fig.savefig(out_local_path, dpi=220)

    # Also show plot in notebook contexts
    plt.show()

    # Print a quick “where to download” breadcrumb
    print(f"Saved PCA cluster plot to: {out_dbfs_path}")
    print(
        "Download via: /files/oncogrid/state_clusters_pca.png "
        "(Databricks FileStore path corresponding to dbfs:/FileStore/...)"
    )
    print(f"Generated at (UTC): {datetime.utcnow().isoformat(timespec='seconds')}")
    print(f"Features plotted: {len(feature_names)}")

    return out_dbfs_path


if __name__ == "__main__":
    # Running as a script inside a Databricks notebook:
    #   %run ./plot_state_clusters_pca
    # Then call:
    #   plot_state_clusters_pca(spark)
    plot_state_clusters_pca(spark)

