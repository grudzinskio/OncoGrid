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

    fig, ax = plt.subplots(figsize=(12, 8))
    if labels is None:
        scatter = ax.scatter(X_pca[:, 0], X_pca[:, 1], s=80, alpha=0.85, color="#2563eb")
    else:
        scatter = ax.scatter(
            X_pca[:, 0],
            X_pca[:, 1],
            c=labels,
            cmap="tab10",
            s=80,
            alpha=0.85,
        )
        plt.colorbar(scatter, ax=ax, label="Cluster")

    if annotate:
        for i, state in enumerate(states):
            ax.annotate(state, (X_pca[i, 0], X_pca[i, 1]), fontsize=7, alpha=0.7)

    ax.set_xlabel(f"PC1 ({pca.explained_variance_ratio_[0]:.1%} variance)")
    ax.set_ylabel(f"PC2 ({pca.explained_variance_ratio_[1]:.1%} variance)")

    title_suffix = f"(k={n_clusters}) " if n_clusters is not None else ""
    ax.set_title(f"State Clusters {title_suffix}— PCA Projection")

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

