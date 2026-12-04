import os
import pandas as pd
import plotly.express as px
import requests
import streamlit as st

st.set_page_config(page_title="AkutuStocks · Dashboard Stok", layout="wide")

TODAY = pd.Timestamp.today().normalize()
DEFAULT_API_URL = "http://localhost:3000/api/v1"


def get_config(key: str, default: str = "") -> str:
    try:
        if key in st.secrets and st.secrets[key]:
            return str(st.secrets[key]).strip()
    except Exception:
        pass
    return os.getenv(key, default).strip()


API_URL = (get_config("API_URL") or DEFAULT_API_URL).rstrip("/")
API_TOKEN = get_config("API_TOKEN")


def build_headers(token: str | None = None) -> dict:
    active_token = (token if token is not None else API_TOKEN).strip()
    headers = {"Content-Type": "application/json"}
    if active_token:
        headers["Authorization"] = f"Bearer {active_token}"
    return headers


@st.cache_data(ttl=60, show_spinner=False)
def fetch_json(endpoint: str, token: str = "", params: dict | None = None) -> dict:
    if not API_URL:
        raise ValueError("API_URL belum diatur.")
    res = requests.get(
        f"{API_URL}{endpoint}",
        params=params,
        headers=build_headers(token),
        timeout=15,
    )
    res.raise_for_status()
    payload = res.json()
    return payload if isinstance(payload, dict) else {"data": payload}


@st.cache_data(ttl=60, show_spinner=False)
def load_inventory_from_api(token: str = ""):
    warehouses = fetch_json("/warehouses", token=token).get("data") or []
    wh_map = {
        w["id"]: w.get("name") or w.get("code") or f"Gudang {w['id']}"
        for w in warehouses
        if isinstance(w, dict) and "id" in w
    }

    products = fetch_json("/products", token=token).get("data") or []
    master_rows = []
    stok_rows = []

    for p in products:
        if not isinstance(p, dict) or p.get("deleted_at"):
            continue
        kode = p.get("code", "")
        master_rows.append(
            {
                "kode_barang": kode,
                "nama_barang": p.get("name", ""),
                "kategori": p.get("category") or "Tanpa Kategori",
                "minimum_stok": int(p.get("min_stock") or 0),
            }
        )

        for s in p.get("stocks") or []:
            if not isinstance(s, dict):
                continue
            wid = s.get("warehouse_id")
            nama_gudang = (
                s.get("warehouse_name")
                or wh_map.get(wid)
                or s.get("warehouse_code")
                or f"Gudang {wid}"
            )
            stok_rows.append(
                {
                    "kode_barang": kode,
                    "id_gudang": wid,
                    "gudang": nama_gudang,
                    "jumlah_stok": int(s.get("quantity") or 0),
                    "letak_rak": s.get("rack_location") or s.get("letak_rak") or "",
                    "tanggal_pengecekan_terakhir": s.get("last_checked_at"),
                }
            )

    master = (
        pd.DataFrame(master_rows).drop_duplicates("kode_barang")
        if master_rows
        else pd.DataFrame(columns=["kode_barang", "nama_barang", "kategori", "minimum_stok"])
    )

    stok = (
        pd.DataFrame(stok_rows)
        if stok_rows
        else pd.DataFrame(
            columns=[
                "kode_barang",
                "id_gudang",
                "gudang",
                "jumlah_stok",
                "letak_rak",
                "tanggal_pengecekan_terakhir",
            ]
        )
    )
    if not stok.empty:
        stok["tanggal_pengecekan_terakhir"] = (
            pd.to_datetime(stok["tanggal_pengecekan_terakhir"], errors="coerce", utc=True)
            .dt.tz_localize(None)
        )

    return master, stok


@st.cache_data(ttl=60, show_spinner=False)
def load_discrepancies_from_api(token: str = "") -> pd.DataFrame:
    rows = fetch_json("/stock-counts/discrepancies", token=token).get("data") or []
    if not rows:
        return pd.DataFrame(
            columns=["source", "status", "product_code", "product_name", "warehouse_name", "difference", "created_at"]
        )

    parsed = []
    for item in rows:
        if not isinstance(item, dict):
            continue
        qty_sys = float(item.get("qty_system") or 0)
        qty_rec = item.get("qty_recount")
        if item.get("difference") is not None:
            diff = float(item.get("difference") or 0)
        elif qty_rec is not None:
            diff = float(qty_rec) - qty_sys
        else:
            diff = 0.0

        parsed.append(
            {
                "source": item.get("source") or "PHYSICAL_COUNT",
                "status": item.get("status") or "OPEN",
                "product_code": item.get("product_code") or "-",
                "product_name": item.get("product_name") or "-",
                "warehouse_name": item.get("warehouse_name") or "-",
                "difference": diff,
                "created_at": item.get("created_at"),
            }
        )

    df = pd.DataFrame(parsed)
    df["created_at"] = pd.to_datetime(df["created_at"], errors="coerce", utc=True).dt.tz_localize(None)
    return df


@st.cache_data(ttl=60, show_spinner=False)
def load_imports_from_api(token: str = "", page: int = 1, limit: int = 50) -> tuple[list[dict], dict]:
    safe_limit = max(1, min(int(limit), 50))
    payload = fetch_json("/imports", token=token, params={"page": page, "limit": safe_limit})
    rows = payload.get("data") or []
    meta = payload.get("meta") or {}
    return (rows if isinstance(rows, list) else []), (meta if isinstance(meta, dict) else {})


def render_api_error(section_name: str, exc: Exception):
    status_code = getattr(getattr(exc, "response", None), "status_code", None)
    if status_code == 401:
        st.warning(f"{section_name}: Token JWT tidak valid atau kedaluwarsa (HTTP 401).")
    elif status_code == 403:
        st.info(f"{section_name}: Akses dibatasi oleh role pengguna pada endpoint ini (HTTP 403).")
    else:
        st.error(f"{section_name}: Gagal mengambil data dari API ({exc}).")


def section_gudang(stok: pd.DataFrame):
    st.subheader("1. Distribusi stok per gudang")
    if stok.empty:
        st.info("Belum ada data stok di database.")
        return

    g = stok.groupby("gudang", as_index=False).agg(
        total_unit=("jumlah_stok", "sum"),
        sku_kosong=("jumlah_stok", lambda s: int((s == 0).sum())),
    )
    total_all = g["total_unit"].sum()
    g["persen"] = (g["total_unit"] / total_all * 100).round(1) if total_all > 0 else 0.0
    g["label"] = g["persen"].astype(str) + "%"

    fig = px.bar(
        g,
        x="gudang",
        y="total_unit",
        text="label",
        labels={"total_unit": "Total unit", "gudang": ""},
    )
    st.plotly_chart(fig, use_container_width=True)
    st.dataframe(g, hide_index=True, use_container_width=True)


def section_zona_rak(stok: pd.DataFrame):
    st.subheader("2. Sebaran stok per zona rak (lorong)")
    if stok.empty:
        st.info("Belum ada data stok di database.")
        return

    rack_series = stok["letak_rak"].fillna("").astype(str).str.strip()
    if rack_series.eq("").all():
        st.info("Field `rack_location` belum tersedia pada response endpoint `/products` saat ini.")
        return

    df = stok.assign(lorong=rack_series.str.extract(r"^[A-Za-z](\d+)-")[0])
    df = df.dropna(subset=["lorong"])
    if df.empty:
        st.info("Format lokasi rak belum sesuai pola zona-lorong yang diharapkan.")
        return

    z = df.groupby(["lorong", "gudang"], as_index=False)["jumlah_stok"].sum()
    z = z.sort_values("lorong", key=lambda s: s.astype(int))

    fig = px.bar(
        z,
        x="lorong",
        y="jumlah_stok",
        color="gudang",
        barmode="stack",
        labels={"lorong": "Lorong", "jumlah_stok": "Total unit", "gudang": "Gudang"},
    )
    st.plotly_chart(fig, use_container_width=True)

    teratas = (
        z.groupby("lorong", as_index=False)["jumlah_stok"]
        .sum()
        .sort_values("jumlah_stok", ascending=False)
        .head(5)
        .rename(columns={"jumlah_stok": "total_unit"})
    )
    st.caption("Lima lorong dengan stok terbanyak")
    st.dataframe(teratas, hide_index=True, use_container_width=True)


def section_stok_rendah(master: pd.DataFrame, stok: pd.DataFrame):
    st.subheader("3. Barang stok rendah dan habis")
    if stok.empty or master.empty:
        st.info("Belum ada data produk atau stok.")
        return

    df = stok.merge(
        master[["kode_barang", "nama_barang", "minimum_stok"]],
        on="kode_barang",
        how="left",
    )
    df = df[(df["jumlah_stok"] <= df["minimum_stok"]) | (df["jumlah_stok"] == 0)].copy()
    if df.empty:
        st.info("Tidak ada barang dengan status stok rendah atau habis.")
        return

    df["status"] = df["jumlah_stok"].map(lambda x: "Habis" if x == 0 else "Rendah")
    df["hari_sejak_cek"] = (TODAY - df["tanggal_pengecekan_terakhir"]).dt.days

    c1, c2 = st.columns(2)
    c1.metric("Habis (per gudang)", int((df["status"] == "Habis").sum()))
    c2.metric("Rendah (per gudang)", int((df["status"] == "Rendah").sum()))

    pilihan = st.multiselect("Filter status", ["Habis", "Rendah"], default=["Habis", "Rendah"])
    tabel = df[df["status"].isin(pilihan)].sort_values(["status", "jumlah_stok"])
    st.dataframe(
        tabel[
            [
                "kode_barang",
                "nama_barang",
                "gudang",
                "jumlah_stok",
                "minimum_stok",
                "status",
                "hari_sejak_cek",
            ]
        ],
        hide_index=True,
        use_container_width=True,
    )


def section_kategori(master: pd.DataFrame, stok: pd.DataFrame):
    st.subheader("4. Komposisi stok per kategori")
    if stok.empty or master.empty:
        st.info("Belum ada data kategori atau stok.")
        return

    per_sku = stok.groupby("kode_barang", as_index=False)["jumlah_stok"].sum()
    per_sku = per_sku.merge(master[["kode_barang", "kategori"]], on="kode_barang", how="left")
    per_sku["kategori"] = per_sku["kategori"].fillna("Tanpa Kategori")

    g = per_sku.groupby("kategori", as_index=False).agg(
        total_unit=("jumlah_stok", "sum"),
        sku_aktif=("jumlah_stok", lambda x: int((x > 0).sum())),
    )
    total_all = g["total_unit"].sum()
    g["persen_unit"] = (g["total_unit"] / total_all * 100).round(1) if total_all > 0 else 0.0
    g = g.sort_values("total_unit", ascending=False)

    fig = px.bar(
        g,
        x="total_unit",
        y="kategori",
        orientation="h",
        labels={"total_unit": "Total unit", "kategori": ""},
    )
    fig.update_layout(yaxis={"categoryorder": "total ascending"})
    st.plotly_chart(fig, use_container_width=True)
    st.dataframe(g, hide_index=True, use_container_width=True)


def section_selisih(discrepancies: pd.DataFrame):
    st.subheader("5. Selisih stok")
    if discrepancies.empty:
        st.info("Belum ada data selisih stok untuk ditampilkan.")
        return

    terbuka = discrepancies[discrepancies["status"] != "RESOLVED"]
    selisih_mutlak = int(terbuka["difference"].abs().sum())
    st.metric("Total selisih mutlak yang masih terbuka", f"{selisih_mutlak:,}")

    c1, c2 = st.columns(2)
    per = discrepancies.groupby("status", as_index=False).size().rename(columns={"size": "jumlah"})
    c1.plotly_chart(
        px.bar(
            per,
            x="status",
            y="jumlah",
            title="Kasus per status",
            category_orders={"status": ["OPEN", "IN_PROGRESS", "RESOLVED"]},
        ),
        use_container_width=True,
    )

    valid_dates = discrepancies.dropna(subset=["created_at"]).copy()
    if not valid_dates.empty:
        valid_dates["minggu"] = valid_dates["created_at"].dt.to_period("W-MON").dt.start_time
        tren = (
            valid_dates.groupby("minggu", as_index=False)
            .size()
            .rename(columns={"size": "kasus_baru"})
            .sort_values("minggu")
        )
        c2.plotly_chart(
            px.line(tren, x="minggu", y="kasus_baru", markers=True, title="Kasus baru per minggu"),
            use_container_width=True,
        )


def section_rekonsiliasi(imports_data: list[dict], meta: dict):
    st.subheader("6. Rekonsiliasi Kasir Pintar")
    if not imports_data:
        st.info("Belum ada riwayat import Kasir Pintar di database.")
        return

    if meta:
        total_items = meta.get("total")
        if total_items is not None:
            st.caption(f"Total batch tercatat: {total_items} (halaman {meta.get('page', 1)} dari {meta.get('total_pages', 1)})")

    rows = []
    detail = []
    for b in imports_data:
        if not isinstance(b, dict):
            continue
        batch_name = b.get("filename") or f"Batch {b.get('id', '')}"
        rows.append(
            {
                "batch": batch_name,
                "Sesuai": int(b.get("matched_count") or 0),
                "Berbeda jumlah": int(b.get("mismatch_count") or 0),
                "Tidak ditemukan": int(b.get("not_found_count") or 0),
                "Total baris": int(b.get("total_rows") or 0),
            }
        )
        for it in b.get("items") or []:
            if isinstance(it, dict) and it.get("status") and it.get("status") != "SAME":
                detail.append(
                    {
                        "batch": batch_name,
                        "kode_barang": it.get("code", "-"),
                        "nama_barang_kasir": it.get("name", "-"),
                        "stok_kasir": it.get("qty"),
                        "jumlah_stok": it.get("system_qty"),
                        "status": it.get("status"),
                    }
                )

    ringkas = pd.DataFrame(rows)
    st.dataframe(ringkas, hide_index=True, use_container_width=True)

    long = ringkas.melt(
        id_vars="batch",
        value_vars=["Sesuai", "Berbeda jumlah", "Tidak ditemukan"],
        var_name="status",
        value_name="jumlah",
    )
    st.plotly_chart(
        px.bar(long, x="batch", y="jumlah", color="status", barmode="stack", title="Hasil rekonsiliasi per batch"),
        use_container_width=True,
    )

    if detail:
        with st.expander("Detail baris yang tidak sesuai"):
            st.dataframe(pd.DataFrame(detail), hide_index=True, use_container_width=True)
    else:
        st.caption("Detail item per baris tersedia pada endpoint preview (`/imports/preview`) saat melakukan import.")


def main():
    st.title("Dashboard Stok AkutuStocks")
    st.caption(f"Sumber data: {API_URL} · {TODAY:%d %b %Y}")

    with st.sidebar:
        st.header("Konfigurasi API")
        token_input = st.text_input(
            "JWT Bearer Token",
            value=API_TOKEN,
            type="password",
            help="Isi token JWT sesuai role (semua role untuk gudang & produk; staff/spv untuk selisih; spv untuk imports).",
        )
        if st.button("Muat Ulang Data", use_container_width=True):
            st.cache_data.clear()
            st.rerun()

    active_token = token_input.strip()
    if not active_token:
        st.warning("Masukkan JWT Bearer Token di sidebar atau atur `API_TOKEN` pada secrets / environment variable.")
        return

    master = pd.DataFrame(columns=["kode_barang", "nama_barang", "kategori", "minimum_stok"])
    stok = pd.DataFrame(
        columns=["kode_barang", "id_gudang", "gudang", "jumlah_stok", "letak_rak", "tanggal_pengecekan_terakhir"]
    )

    try:
        master, stok = load_inventory_from_api(active_token)
    except Exception as e:
        render_api_error("Gudang & Produk", e)

    section_gudang(stok)
    st.divider()
    section_zona_rak(stok)
    st.divider()
    section_stok_rendah(master, stok)
    st.divider()
    section_kategori(master, stok)
    st.divider()

    try:
        discrepancies = load_discrepancies_from_api(active_token)
        section_selisih(discrepancies)
    except Exception as e:
        st.subheader("5. Selisih stok")
        render_api_error("Selisih stok", e)

    st.divider()

    try:
        imports_data, meta = load_imports_from_api(active_token, page=1, limit=50)
        section_rekonsiliasi(imports_data, meta)
    except Exception as e:
        st.subheader("6. Rekonsiliasi Kasir Pintar")
        render_api_error("Rekonsiliasi Kasir Pintar", e)

    if __name__ == "__main__":
        pass


if __name__ == "__main__":
    main()