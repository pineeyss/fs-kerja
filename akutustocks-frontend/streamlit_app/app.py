import re
from pathlib import Path

import pandas as pd
import plotly.express as px
import requests
import streamlit as st

st.set_page_config(page_title="AkutuStocks · Dashboard Stok", layout="wide")

DATA_DIR = Path(__file__).parent / "data"
TODAY = pd.Timestamp.today().normalize()

DEFAULT_API_URL = "http://localhost:3000/api/v1"
try:
    API_URL = st.secrets.get("API_URL", DEFAULT_API_URL)
except Exception:
    API_URL = DEFAULT_API_URL


# ---------- Helper waktu & akses data ----------
def to_naive_dt(series: pd.Series) -> pd.Series:
    dt = pd.to_datetime(series, errors="coerce", utc=True)
    return dt.dt.tz_localize(None)


def _extract_list(payload):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        data = payload.get("data", payload)
        if isinstance(data, list):
            return data
        if isinstance(data, dict):
            for key in (
                "items",
                "rows",
                "products",
                "warehouses",
                "stocks",
                "stockCounts",
                "stock_counts",
                "imports",
                "batches",
            ):
                if isinstance(data.get(key), list):
                    return data[key]
    return []


@st.cache_data(ttl=30, show_spinner=False)
def fetch_api(endpoint: str, token: str):
    if not API_URL or not token.strip():
        return None, "Token JWT belum diisi."
    headers = {"Authorization": f"Bearer {token.strip()}"}
    try:
        res = requests.get(f"{API_URL.rstrip('/')}{endpoint}", headers=headers, timeout=10)
        res.raise_for_status()
        return res.json(), None
    except Exception as exc:
        return None, str(exc)


@st.cache_data(ttl=60, show_spinner=False)
def read_csv(path: str) -> pd.DataFrame:
    return pd.read_csv(path, encoding="utf-8-sig")


def _normalize_from_api(token: str):
    prod_raw, prod_err = fetch_api("/products", token)
    wh_raw, wh_err = fetch_api("/warehouses", token)

    if prod_err and wh_err:
        return None, None, f"API tidak dapat diakses ({prod_err}). Menggunakan fallback CSV lokal."

    products = _extract_list(prod_raw)
    warehouses = _extract_list(wh_raw)
    if not products:
        return None, None, "Endpoint /products kosong atau belum mengembalikan daftar produk."

    wh_map = {}
    for w in warehouses:
        wid = w.get("id") or w.get("warehouse_id") or w.get("id_gudang")
        wname = w.get("name") or w.get("warehouse_name") or w.get("nama_gudang")
        if wid is not None:
            wh_map[str(wid)] = wname or f"Gudang {wid}"

    master_rows = []
    stock_rows = []

    for p in products:
        pid = p.get("id") or p.get("product_id")
        kode = str(p.get("sku") or p.get("kode_barang") or p.get("code") or pid or "")
        nama = str(p.get("name") or p.get("nama_barang") or "(tanpa nama)")
        kategori = str(
            p.get("category_name")
            or p.get("kategori")
            or (p.get("category", {}).get("name") if isinstance(p.get("category"), dict) else None)
            or p.get("category_id")
            or "Tanpa kategori"
        )
        min_stok = pd.to_numeric(
            p.get("min_stock") if p.get("min_stock") is not None else p.get("minimum_stok", 0),
            errors="coerce",
        )
        min_stok = 0 if pd.isna(min_stok) else min_stok

        master_rows.append({
            "kode_barang": kode,
            "nama_barang": nama,
            "kategori": kategori,
            "minimum_stok": min_stok,
        })

        nested_stocks = p.get("stocks") or p.get("inventories") or p.get("warehouse_stocks")
        if isinstance(nested_stocks, list) and nested_stocks:
            for s in nested_stocks:
                wid = str(s.get("warehouse_id") or s.get("id_gudang") or "")
                gudang_label = (
                    s.get("warehouse_name")
                    or wh_map.get(wid)
                    or (f"Gudang {wid}" if wid else "Gudang Utama")
                )
                qty = pd.to_numeric(
                    s.get("quantity") if s.get("quantity") is not None else s.get("jumlah_stok", 0),
                    errors="coerce",
                )
                tgl = s.get("last_checked_at") or s.get("tanggal_pengecekan_terakhir") or s.get("updated_at")
                rak = s.get("rack_location") or s.get("letak_rak") or ""
                stock_rows.append({
                    "kode_barang": kode,
                    "nama_barang": nama,
                    "kategori": kategori,
                    "gudang": gudang_label,
                    "letak_rak": str(rak),
                    "jumlah_stok": 0 if pd.isna(qty) else qty,
                    "tanggal_pengecekan_terakhir": to_naive_dt(pd.Series([tgl])).iloc[0],
                })
        else:
            qty = pd.to_numeric(
                p.get("total_stock") if p.get("total_stock") is not None else p.get("jumlah_stok", 0),
                errors="coerce",
            )
            tgl = p.get("last_checked_at") or p.get("tanggal_pengecekan_terakhir") or p.get("updated_at")
            rak = p.get("rack_location") or p.get("letak_rak") or ""
            gudang_label = p.get("warehouse_name") or "Semua Gudang"
            stock_rows.append({
                "kode_barang": kode,
                "nama_barang": nama,
                "kategori": kategori,
                "gudang": gudang_label,
                "letak_rak": str(rak),
                "jumlah_stok": 0 if pd.isna(qty) else qty,
                "tanggal_pengecekan_terakhir": to_naive_dt(pd.Series([tgl])).iloc[0],
            })

    master_df = pd.DataFrame(master_rows).drop_duplicates("kode_barang")
    stok_df = pd.DataFrame(stock_rows)
    if not stok_df.empty and "tanggal_pengecekan_terakhir" in stok_df.columns:
        stok_df["tanggal_pengecekan_terakhir"] = to_naive_dt(stok_df["tanggal_pengecekan_terakhir"])
    return master_df, stok_df, None


@st.cache_data(ttl=60, show_spinner=False)
def load_local():
    master_path = DATA_DIR / "barang_master_akutustocks.csv"
    stok_path = DATA_DIR / "stok_barang_akutustocks.csv"

    if not master_path.exists() or not stok_path.exists():
        master_empty = pd.DataFrame(columns=["kode_barang", "nama_barang", "id_kategori", "minimum_stok"])
        stok_empty = pd.DataFrame(columns=[
            "kode_barang",
            "id_gudang",
            "gudang",
            "letak_rak",
            "jumlah_stok",
            "tanggal_pengecekan_terakhir",
        ])
        return master_empty, stok_empty

    master = read_csv(str(master_path))
    master = (
        master[["kode_barang", "nama_barang", "id_kategori", "minimum_stok"]]
        .drop_duplicates("kode_barang")
    )
    stok = read_csv(str(stok_path))
    stok["tanggal_pengecekan_terakhir"] = to_naive_dt(stok["tanggal_pengecekan_terakhir"])
    stok["gudang"] = "Gudang " + stok["id_gudang"].astype(str)
    return master, stok


@st.cache_data(ttl=60, show_spinner=False)
def load_kasir() -> pd.DataFrame:
    cols = ["batch", "kode_barang", "nama_barang_kasir", "stok_kasir", "kategori_kasir"]
    kasir_dir = DATA_DIR / "kasir"
    if not kasir_dir.exists():
        return pd.DataFrame(columns=cols)
    frames = []
    for f in sorted(kasir_dir.glob("*.csv")):
        df = read_csv(str(f)).rename(columns={
            "data_kode_barang": "kode_barang",
            "data_nama_barang": "nama_barang_kasir",
            "data_stok": "stok_kasir",
            "kategori": "kategori_kasir",
        })
        df["batch"] = f.stem
        for c in cols:
            if c not in df.columns:
                df[c] = pd.NA
        frames.append(df[cols])
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame(columns=cols)


def parse_batch_date(nama: str):
    m = re.search(r"(\d{4})[-_]?(\d{2})[-_]?(\d{2})", nama)
    if not m:
        return pd.NaT
    try:
        return pd.Timestamp(f"{m[1]}-{m[2]}-{m[3]}")
    except ValueError:
        return pd.NaT


def terapkan_filter(stok: pd.DataFrame, f: dict, dengan_periode: bool = True) -> pd.DataFrame:
    if stok.empty:
        return stok.copy()
    df = stok[stok["gudang"].isin(f["gudang"]) & stok["kategori"].isin(f["kategori"])].copy()
    if f["cari"]:
        kata = f["cari"]
        df = df[
            df["nama_barang"].str.contains(kata, case=False, na=False, regex=False)
            | df["kode_barang"].str.contains(kata, case=False, na=False, regex=False)
        ]
    if dengan_periode and not f["semua_periode"] and "tanggal_pengecekan_terakhir" in df.columns:
        tgl_col = to_naive_dt(df["tanggal_pengecekan_terakhir"])
        if tgl_col.notna().any():
            df = df[
                tgl_col.isna()
                | tgl_col.between(f["start"], f["end"] + pd.Timedelta(days=1) - pd.Timedelta(seconds=1))
            ]
    return df


# ---------- 0. Ringkasan & aktivitas pengecekan ----------
def section_ringkasan(stok: pd.DataFrame):
    st.subheader("Ringkasan & aktivitas pengecekan")
    tgl_cek = to_naive_dt(stok["tanggal_pengecekan_terakhir"])
    lama = (TODAY - tgl_cek).dt.days

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Total unit", f"{int(pd.to_numeric(stok['jumlah_stok'], errors='coerce').fillna(0).sum()):,}")
    c2.metric("Jumlah SKU", stok["kode_barang"].nunique())
    c3.metric("Stok kosong", int((pd.to_numeric(stok["jumlah_stok"], errors="coerce").fillna(0) == 0).sum()))
    c4.metric("Belum dicek > 30 hari", int((lama > 30).sum()))

    t = stok.assign(_tgl_cek=tgl_cek).dropna(subset=["_tgl_cek"]).copy()
    if t.empty:
        return
    t["minggu"] = t["_tgl_cek"].dt.to_period("W").dt.start_time
    tren = t.groupby(["minggu", "gudang"], as_index=False).size().rename(columns={"size": "jumlah_cek"})
    fig = px.line(
        tren,
        x="minggu",
        y="jumlah_cek",
        color="gudang",
        markers=True,
        title="Jumlah barang yang dicek per minggu",
        labels={"minggu": "Minggu", "jumlah_cek": "Jumlah barang dicek", "gudang": "Gudang"},
    )
    st.plotly_chart(fig, use_container_width=True)


# ---------- 1. Distribusi stok per gudang ----------
def section_gudang(stok: pd.DataFrame):
    st.subheader("1. Distribusi stok per gudang")
    df = stok.copy()
    df["jumlah_stok"] = pd.to_numeric(df["jumlah_stok"], errors="coerce").fillna(0)
    g = df.groupby("gudang", as_index=False).agg(
        total_unit=("jumlah_stok", "sum"),
        sku_kosong=("jumlah_stok", lambda s: int((s == 0).sum())),
    )
    total_all = g["total_unit"].sum()
    g["persen"] = (g["total_unit"] / total_all * 100).round(1) if total_all > 0 else 0.0
    g["label"] = g["persen"].astype(str) + "%"

    fig = px.bar(g, x="gudang", y="total_unit", text="label", labels={"total_unit": "Total unit", "gudang": ""})
    st.plotly_chart(fig, use_container_width=True)
    st.dataframe(g, hide_index=True, use_container_width=True)


# ---------- 2. Sebaran stok per zona rak (lorong) ----------
def section_zona_rak(stok: pd.DataFrame):
    st.subheader("2. Sebaran stok per zona rak (lorong)")
    if "letak_rak" not in stok.columns or stok["letak_rak"].replace("", pd.NA).dropna().empty:
        st.info("Data lokasi rak (`letak_rak`) belum tersedia pada sumber data ini.")
        return

    df = stok.assign(lorong=pd.to_numeric(stok["letak_rak"].astype(str).str.extract(r"^[A-Z](\d+)-")[0]))
    df = df.dropna(subset=["lorong"])
    if df.empty:
        st.info("Tidak ada format kode rak yang cocok (contoh yang diharapkan: A18-2).")
        return

    df["lorong"] = df["lorong"].astype(int)
    df["jumlah_stok"] = pd.to_numeric(df["jumlah_stok"], errors="coerce").fillna(0)
    z = df.groupby(["lorong", "gudang"], as_index=False)["jumlah_stok"].sum().sort_values("lorong")

    fig = px.bar(
        z,
        x="lorong",
        y="jumlah_stok",
        color="gudang",
        barmode="stack",
        labels={"lorong": "Lorong", "jumlah_stok": "Total unit", "gudang": "Gudang"},
    )
    fig.update_xaxes(type="category")
    st.plotly_chart(fig, use_container_width=True)

    teratas = (
        z.groupby("lorong", as_index=False)["jumlah_stok"]
        .sum()
        .sort_values("jumlah_stok", ascending=False)
        .head(5)
        .rename(columns={"jumlah_stok": "total_unit"})
    )
    st.write("Lima lorong dengan stok terbanyak")
    st.dataframe(teratas, hide_index=True, use_container_width=True)


# ---------- 3. Barang stok rendah dan habis ----------
def section_stok_rendah(master: pd.DataFrame, stok: pd.DataFrame):
    st.subheader("3. Barang stok rendah dan habis")
    df = stok.copy()
    df["jumlah_stok"] = pd.to_numeric(df["jumlah_stok"], errors="coerce").fillna(0)

    if not master.empty and "kode_barang" in master.columns and "minimum_stok" in master.columns:
        df = df.merge(master[["kode_barang", "minimum_stok"]].drop_duplicates("kode_barang"), on="kode_barang", how="left")
    if "minimum_stok" not in df.columns:
        df["minimum_stok"] = 0
    df["minimum_stok"] = pd.to_numeric(df["minimum_stok"], errors="coerce").fillna(0)

    df = df[(df["jumlah_stok"] <= df["minimum_stok"]) | (df["jumlah_stok"] == 0)].copy()
    df["status"] = df["jumlah_stok"].map(lambda x: "Habis" if x == 0 else "Rendah")
    df["hari_sejak_cek"] = (TODAY - to_naive_dt(df["tanggal_pengecekan_terakhir"])).dt.days

    c1, c2 = st.columns(2)
    c1.metric("Habis (per gudang)", int((df["status"] == "Habis").sum()))
    c2.metric("Rendah (per gudang)", int((df["status"] == "Rendah").sum()))

    pilihan = st.multiselect("Filter status", ["Habis", "Rendah"], default=["Habis", "Rendah"])
    tabel = df[df["status"].isin(pilihan)].sort_values(["status", "jumlah_stok"])
    st.dataframe(
        tabel[["kode_barang", "nama_barang", "gudang", "letak_rak", "jumlah_stok", "minimum_stok", "status", "hari_sejak_cek"]],
        hide_index=True,
        use_container_width=True,
    )


# ---------- 4. Stok per kategori ----------
def section_kategori(stok: pd.DataFrame):
    st.subheader("4. Komposisi stok per kategori")
    df = stok.copy()
    df["jumlah_stok"] = pd.to_numeric(df["jumlah_stok"], errors="coerce").fillna(0)
    per_sku = df.groupby(["kode_barang", "kategori"], as_index=False)["jumlah_stok"].sum()

    g = per_sku.groupby("kategori", as_index=False).agg(
        total_unit=("jumlah_stok", "sum"),
        sku_aktif=("jumlah_stok", lambda x: int((x > 0).sum())),
    )
    total_all = g["total_unit"].sum()
    g["persen_unit"] = (g["total_unit"] / total_all * 100).round(1) if total_all > 0 else 0.0
    g = g.sort_values("total_unit", ascending=False)

    fig = px.bar(g, x="total_unit", y="kategori", orientation="h", labels={"total_unit": "Total unit", "kategori": ""})
    fig.update_layout(yaxis={"categoryorder": "total ascending"})
    st.plotly_chart(fig, use_container_width=True)
    st.dataframe(g, hide_index=True, use_container_width=True)


# ---------- 5. Selisih stok (API / Stock Counts) ----------
def section_selisih(f: dict):
    st.subheader("5. Selisih stok")
    if not f["token"]:
        st.info("Masukkan JWT Bearer Token di sidebar untuk mengambil data stok/selisih dari backend API.")
        return

    raw, err = fetch_api("/stock-counts", f["token"])
    if err:
        st.warning(f"Belum bisa mengambil data selisih dari API (/stock-counts): {err}")
        return

    items = _extract_list(raw)
    if not items:
        st.info("Data /stock-counts belum tersedia atau masih kosong.")
        return

    st.dataframe(pd.DataFrame(items), hide_index=True, use_container_width=True)


# ---------- 6. Rekonsiliasi Kasir Pintar ----------
def section_rekonsiliasi(stok: pd.DataFrame, kasir: pd.DataFrame, f: dict):
    st.subheader("6. Rekonsiliasi Kasir Pintar")
    if kasir.empty:
        st.info("Belum ada file di data/kasir/.")
        return

    kasir = kasir.copy()
    kasir["tgl_batch"] = kasir["batch"].map(parse_batch_date)

    if not f["semua_periode"] and kasir["tgl_batch"].notna().any():
        kasir = kasir[kasir["tgl_batch"].isna() | kasir["tgl_batch"].between(f["start"], f["end"])]
    kasir = kasir[kasir["kategori_kasir"].isna() | kasir["kategori_kasir"].isin(f["kategori"])]
    if f["cari"]:
        kasir = kasir[
            kasir["nama_barang_kasir"].str.contains(f["cari"], case=False, na=False, regex=False)
            | kasir["kode_barang"].str.contains(f["cari"], case=False, na=False, regex=False)
        ]

    semua_batch = sorted(kasir["batch"].dropna().unique())
    if not semua_batch:
        st.info("Tidak ada batch kasir pada periode/kategori yang dipilih.")
        return
    batch_pilih = st.multiselect("Batch yang dibandingkan", semua_batch, default=semua_batch)
    kasir = kasir[kasir["batch"].isin(batch_pilih)]
    if kasir.empty:
        st.info("Pilih minimal satu batch.")
        return

    stok_clean = stok.copy()
    stok_clean["jumlah_stok"] = pd.to_numeric(stok_clean["jumlah_stok"], errors="coerce").fillna(0)
    total_stok = stok_clean.groupby("kode_barang", as_index=False)["jumlah_stok"].sum()

    rows, detail = [], []
    for batch, k in kasir.groupby("batch"):
        duplikat = int(k["kode_barang"].duplicated().sum())
        k = k.drop_duplicates("kode_barang")
        k["stok_kasir"] = pd.to_numeric(k["stok_kasir"], errors="coerce")
        m = k.merge(total_stok, on="kode_barang", how="outer", indicator=True)
        m["selisih"] = m["stok_kasir"] - m["jumlah_stok"]

        merge_str = m["_merge"].astype(str)
        status = merge_str.map({
            "both": "Sesuai",
            "left_only": "Hanya di kasir",
            "right_only": "Hanya di gudang",
        })
        status = status.mask(merge_str.eq("both") & (m["selisih"] != 0), "Berbeda jumlah")
        m["status"] = status
        m["batch"] = batch
        detail.append(m)

        cnt = status.value_counts()
        rows.append({
            "batch": batch,
            "Sesuai": int(cnt.get("Sesuai", 0)),
            "Berbeda jumlah": int(cnt.get("Berbeda jumlah", 0)),
            "Hanya di kasir": int(cnt.get("Hanya di kasir", 0)),
            "Hanya di gudang": int(cnt.get("Hanya di gudang", 0)),
            "Duplikat (diabaikan)": duplikat,
        })

    ringkas = pd.DataFrame(rows)
    st.dataframe(ringkas, hide_index=True, use_container_width=True)

    long = ringkas.melt(
        id_vars="batch",
        value_vars=["Sesuai", "Berbeda jumlah", "Hanya di kasir", "Hanya di gudang"],
        var_name="status",
        value_name="jumlah",
    )
    st.plotly_chart(
        px.bar(long, x="batch", y="jumlah", color="status", barmode="stack", title="Hasil rekonsiliasi per batch"),
        use_container_width=True,
    )

    with st.expander("Detail baris yang tidak sesuai", expanded=True):
        det = pd.concat(detail, ignore_index=True)
        det = det[det["status"] != "Sesuai"]
        c1, c2 = st.columns(2)
        status_pilih = c1.multiselect(
            "Status",
            ["Berbeda jumlah", "Hanya di kasir", "Hanya di gudang"],
            default=["Berbeda jumlah", "Hanya di kasir", "Hanya di gudang"],
        )
        min_selisih = c2.number_input("Selisih mutlak minimal", min_value=0, value=0, step=1)
        det = det[det["status"].isin(status_pilih)]
        det = det[det["selisih"].abs().fillna(min_selisih) >= min_selisih]
        det = det.assign(abs_selisih=det["selisih"].abs()).sort_values("abs_selisih", ascending=False)
        st.dataframe(
            det[["batch", "kode_barang", "nama_barang_kasir", "stok_kasir", "jumlah_stok", "selisih", "status"]],
            hide_index=True,
            use_container_width=True,
        )
    st.caption(
        "Stok gudang pada rekonsiliasi mengikuti filter gudang dan kategori, "
        "tetapi tidak dipotong periode agar total stok barang tetap utuh."
    )


# ---------- Main ----------
def main():
    st.title("Dashboard Stok AkutuStocks")

    master_csv, stok_csv = load_local()
    kasir = load_kasir()

    if not master_csv.empty and "kode_barang" in master_csv.columns:
        kategori_map = (
            kasir.dropna(subset=["kategori_kasir"])
            .drop_duplicates("kode_barang")
            .set_index("kode_barang")["kategori_kasir"]
            if not kasir.empty and "kategori_kasir" in kasir.columns
            else pd.Series(dtype=str)
        )
        fallback_kat = (
            "Kategori " + master_csv["id_kategori"].astype(str)
            if "id_kategori" in master_csv.columns
            else "Tanpa kategori"
        )
        m_csv = master_csv.assign(
            kategori=master_csv["kode_barang"].map(kategori_map).fillna(fallback_kat)
        )
    else:
        m_csv = pd.DataFrame(columns=["kode_barang", "nama_barang", "kategori", "minimum_stok"])

    if not stok_csv.empty:
        if not m_csv.empty and "kode_barang" in m_csv.columns:
            cols_m = [c for c in ["kode_barang", "nama_barang", "kategori"] if c in m_csv.columns]
            if len(cols_m) > 1:
                stok_csv = stok_csv.merge(m_csv[cols_m], on="kode_barang", how="left")

        if "nama_barang" not in stok_csv.columns:
            stok_csv["nama_barang"] = "(tanpa nama)"
        else:
            stok_csv["nama_barang"] = stok_csv["nama_barang"].fillna("(tanpa nama)")

        if "kategori" not in stok_csv.columns:
            stok_csv["kategori"] = "Tanpa kategori"
        else:
            stok_csv["kategori"] = stok_csv["kategori"].fillna("Tanpa kategori")
    else:
        stok_csv = pd.DataFrame(columns=[
            "kode_barang",
            "nama_barang",
            "kategori",
            "gudang",
            "letak_rak",
            "jumlah_stok",
            "tanggal_pengecekan_terakhir",
        ])

    st.sidebar.header("Konfigurasi API")
    token = st.sidebar.text_input(
        "JWT Bearer Token",
        type="password",
        placeholder="Tempel token JWT dari login...",
    ).strip()
    if st.sidebar.button("Muat Ulang Data", use_container_width=True):
        st.cache_data.clear()
        st.rerun()

    sumber_label = "File CSV lokal"
    master, stok = m_csv, stok_csv

    if token:
        api_master, api_stok, api_note = _normalize_from_api(token)
        if api_master is not None and api_stok is not None and not api_stok.empty:
            master, stok = api_master, api_stok
            sumber_label = f"API backend ({API_URL})"
        elif api_note:
            st.info(api_note)

    if not stok.empty and "tanggal_pengecekan_terakhir" in stok.columns:
        stok["tanggal_pengecekan_terakhir"] = to_naive_dt(stok["tanggal_pengecekan_terakhir"])

    st.sidebar.divider()
    st.sidebar.header("Filter")

    tgl = stok["tanggal_pengecekan_terakhir"].dropna() if "tanggal_pengecekan_terakhir" in stok.columns else pd.Series(dtype="datetime64[ns]")
    if tgl.empty:
        tmin = tmax = TODAY
    else:
        tmin, tmax = tgl.min().normalize(), tgl.max().normalize()

    preset = st.sidebar.radio(
        "Periode pengecekan",
        ["Semua", "7 hari terakhir", "30 hari terakhir", "90 hari terakhir", "Kustom"],
        help="Dihitung dari tanggal pengecekan terbaru di data.",
    )
    semua = preset == "Semua"
    if preset == "Kustom":
        rentang = st.sidebar.date_input(
            "Rentang tanggal",
            (tmin.date(), tmax.date()),
            min_value=tmin.date(),
            max_value=tmax.date(),
        )
        if isinstance(rentang, (tuple, list)) and len(rentang) == 2:
            start, end = pd.Timestamp(rentang[0]), pd.Timestamp(rentang[1])
        else:
            start, end = tmin, tmax
    elif semua:
        start, end = tmin, tmax
    else:
        hari = int(preset.split()[0])
        start, end = max(tmin, tmax - pd.Timedelta(days=hari)), tmax

    gudang_opsi = sorted(stok["gudang"].dropna().unique()) if "gudang" in stok.columns else []
    gudang = st.sidebar.multiselect("Gudang", gudang_opsi, default=gudang_opsi)

    kategori_opsi = sorted(stok["kategori"].dropna().unique()) if "kategori" in stok.columns else []
    kategori = st.sidebar.multiselect("Kategori", kategori_opsi, default=kategori_opsi)

    cari = st.sidebar.text_input("Cari nama produk / kode", placeholder="mis. socks, trainer, FKS-SOC").strip()

    f = {
        "token": token,
        "start": start,
        "end": end,
        "semua_periode": semua,
        "gudang": gudang,
        "kategori": kategori,
        "cari": cari,
    }

    stok_f = terapkan_filter(stok, f)
    stok_rekon = terapkan_filter(stok, f, dengan_periode=False)

    periode = "Semua periode" if f["semua_periode"] else f"{f['start']:%d %b %Y} – {f['end']:%d %b %Y}"
    st.caption(
        f"Sumber data: {sumber_label} · Periode: {periode} · "
        f"{len(f['gudang'])} gudang · {len(f['kategori'])} kategori"
        + (f" · Pencarian: \"{f['cari']}\"" if f["cari"] else "")
    )

    if not f["gudang"] or not f["kategori"]:
        st.warning(
            "Pilih minimal satu gudang dan satu kategori di sidebar. "
            "Jika memakai token JWT, pastikan token sudah valid dan klik Muat Ulang Data."
        )
        st.stop()
    if stok_f.empty:
        st.warning("Tidak ada data stok pada filter yang dipilih. Coba perlebar periode atau ubah kata pencarian.")
        st.stop()

    section_ringkasan(stok_f)
    st.divider()
    section_gudang(stok_f)
    st.divider()
    section_zona_rak(stok_f)
    st.divider()
    section_stok_rendah(master, stok_f)
    st.divider()
    section_kategori(stok_f)
    st.divider()
    section_selisih(f)
    st.divider()
    section_rekonsiliasi(stok_rekon, kasir, f)


if __name__ == "__main__":
    main()