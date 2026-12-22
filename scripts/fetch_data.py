#!/usr/bin/env python3
"""Descarga fundamentales SEC EDGAR + precio Yahoo y genera JSON por empresa.
Uso: python3 scripts/fetch_data.py [--limit N] [--tickers ACN,MSFT]
Respeta SEC: User-Agent identificable y <=5 peticiones/segundo."""
import argparse, http.cookiejar, json, os, re, sys, time, urllib.parse, urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
UA = {"User-Agent": "GraficosEmpresas/1.0 (proyecto personal; contacto expositoarandap@gmail.com)",
      "Accept-Encoding": "gzip"}
_last = [0.0]
def get(url, sec=True):
    if sec:
        wait = 0.22 - (time.time() - _last[0])
        if wait > 0: time.sleep(wait)
        _last[0] = time.time()
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read()
        if r.headers.get("Content-Encoding") == "gzip":
            import gzip; raw = gzip.decompress(raw)
        return raw

def sp500_tickers():
    try:
        html = get("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies", sec=False).decode("utf-8", "ignore")
        syms = re.findall(r'<a[^>]+class="external text"[^>]*>([A-Z][A-Z0-9.\-]{0,6})</a>', html)
        out = []
        for s in syms:
            s = s.replace(".", "-")
            if s not in out: out.append(s)
        if len(out) > 400: return out
    except Exception as e:
        print("Wikipedia S&P500 falló:", e, file=sys.stderr)
    return FALLBACK

FALLBACK = """AAPL MSFT NVDA AMZN GOOGL META BRK-B AVGO TSLA JPM LLY V MA UNH XOM COST HD PG JNJ ABBV NFLX CRM ORCL WMT BAC KO PEP MRK CVX ACN CSCO MCD ABT AMD LIN TMUS IBM GE CAT TXN QCOM AMGN HON UNP LOW INTU AMAT BKNG ISRG GS MS BLK SCHW ADP MDT SYK GILD REGN LRCX PANW KLAC SNPS CDNS MAR CTAS ADSK PAYX ORLY ROST FAST EA DD NKE DIS BA MMM INTC F GM T VZ PFE C WFC AXP SBUX UBER ABNB PYPL SQ SHOP MELI FDS SPGI MCO ICE CME NDAQ TGT DG DLTR YUM CMG LULU MAR HLT DAL UAL LUV FDX UPS DE MMM EMR ETN ITW GD LMT RTX NOC BA HON MMM""".split()

CONCEPTS = {  # clave: (tipo, [conceptos us-gaap en orden de preferencia])
 "rev": ("ltm", ["RevenueFromContractWithCustomerExcludingAssessedTax","Revenues","SalesRevenueNet","RevenueFromContractWithCustomerIncludingAssessedTax"]),
 "ebit": ("ltm", ["OperatingIncomeLoss"]),
 "net": ("ltm", ["NetIncomeLoss","ProfitLoss"]),
 "cfo": ("ltm", ["NetCashProvidedByUsedInOperatingActivities","NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"]),
 "capex": ("ltm", ["PaymentsToAcquirePropertyPlantAndEquipment","PaymentsToAcquireProductiveAssets"]),
 "acq": ("ltm", ["PaymentsToAcquireBusinessesNetOfCashAcquired","PaymentsToAcquireBusinessesGross"]),
 "repurchase": ("ltm", ["PaymentsForRepurchaseOfCommonStock"]),
 "divs": ("ltm", ["PaymentsOfDividendsCommonStock","PaymentsOfDividends"]),
 "sbc": ("ltm", ["ShareBasedCompensation","AllocatedShareBasedCompensationExpense"]),
 "interest": ("ltm", ["InterestExpense","InterestExpenseDebt","InterestAndDebtExpense","InterestExpenseNonoperating"]),
 "da": ("ltm", ["DepreciationDepletionAndAmortization","DepreciationAmortizationAndAccretionNet","DepreciationAmortizationAndOther","DepreciationAndAmortization","Depreciation"]),
 "eps": ("ltm", ["EarningsPerShareDiluted"]),
 "dps": ("ltm", ["CommonStockDividendsPerShareDeclared","CommonStockDividendsPerShareCashPaid"]),
 "assets": ("inst", ["Assets"]), "liab": ("inst", ["Liabilities"]),
 "equity": ("inst", ["StockholdersEquity","StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"]),
 "cash": ("inst", ["CashAndCashEquivalentsAtCarryingValue"]),
 "stinv": ("inst", ["ShortTermInvestments","AvailableForSaleSecuritiesCurrent"]),
 "ca": ("inst", ["AssetsCurrent"]), "cl": ("inst", ["LiabilitiesCurrent"]),
 "debt_nc": ("inst", ["LongTermDebtNoncurrent"]), "debt_c": ("inst", ["LongTermDebtCurrent","DebtCurrent"]),
 "lease_nc": ("inst", ["OperatingLeaseLiabilityNoncurrent"]), "lease_c": ("inst", ["OperatingLeaseLiabilityCurrent"]),
 "shares": ("inst", ["EntityCommonStockSharesOutstanding","CommonStockSharesOutstanding"]),
}

def parse(d): return datetime.strptime(d, "%Y-%m-%d").date()

def series_from_facts(facts, concepts, kind, return_quarters=False):
    rows_all=[]
    for tax in ("us-gaap","dei"):
        for concept in concepts:
            node=facts.get(tax,{}).get(concept)
            if not node: continue
            for u in ("USD","shares","USD/shares"):
                if u in node.get("units",{}): rows_all += node["units"][u]; break
    if not rows_all: return ({}, {}) if return_quarters else {}
    if kind=="inst":
        best={}
        for r in rows_all:
            if r.get("form") not in ("10-Q","10-K","20-F","40-F"): continue
            e=r["end"]
            if e not in best or r.get("filed","")>best[e].get("filed",""): best[e]=r
        out={e:r["val"] for e,r in best.items()}
        return (out, {}) if return_quarters else out
    # Flujo: los estados de caja vienen acumulados YTD; derivar trimestre restando
    # el acumulado anterior con el mismo inicio de ejercicio. P&L viene trimestral.
    by_start={}
    for r in rows_all:
        if "start" not in r or r.get("form") not in ("10-Q","10-K","20-F","40-F"): continue
        dur=(parse(r["end"])-parse(r["start"])).days
        if dur<55 or dur>400: continue
        by_start.setdefault(r["start"],{})[r["end"]]=max(by_start.get(r["start"],{}).get(r["end"],r),r,key=lambda x:x.get("filed",""))
    quarters={}
    for start,ends in by_start.items():
        prev_end,prev_val=None,0
        for end in sorted(ends):
            r=ends[end]; dur=(parse(end)-parse(start)).days
            if dur<=125:
                q=r["val"]
            elif prev_end and (parse(end)-parse(prev_end)).days<=125:
                q=r["val"]-prev_val
            else:
                q=None
            if q is not None:
                if end not in quarters or r.get("filed","")>quarters[end][1]: quarters[end]=(q,r.get("filed",""))
            prev_end,prev_val=end,r["val"]
    ends=sorted(quarters); out={}
    for i in range(3,len(ends)):
        w=ends[i-3:i+1]
        if (parse(w[-1])-parse(w[0])).days<=400:
            out[w[-1]]=sum(quarters[e][0] for e in w)
    if return_quarters:
        # Trimestre suelto + fecha de presentación (filed) del 10-Q/10-K.
        return out, {e:{"val":quarters[e][0],"filed":quarters[e][1]} for e in ends}
    return out

_yahoo = {"opener": None, "crumb": None}
def yahoo_profile(ticker):
    """Perfil Yahoo (sector/industria/descripción); {} si falla, sin romper la descarga."""
    try:
        if _yahoo["opener"] is None:
            cj = http.cookiejar.CookieJar()
            _yahoo["opener"] = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
            try:
                _yahoo["opener"].open(urllib.request.Request("https://fc.yahoo.com", headers={"User-Agent": "Mozilla/5.0"}), timeout=20)
            except Exception:
                pass
            req = urllib.request.Request("https://query1.finance.yahoo.com/v1/test/getcrumb", headers={"User-Agent": "Mozilla/5.0"})
            with _yahoo["opener"].open(req, timeout=20) as r:
                _yahoo["crumb"] = r.read().decode("utf-8", "ignore").strip()
        sym = ticker
        url = (f"https://query1.finance.yahoo.com/v10/finance/quoteSummary/{sym}"
               f"?modules=assetProfile&crumb={urllib.parse.quote(_yahoo['crumb'])}")
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with _yahoo["opener"].open(req, timeout=30) as r:
            j = json.loads(r.read())
        a = j["quoteSummary"]["result"][0]["assetProfile"]
        out = {"sector": a.get("sector") or "", "industry": a.get("industry") or "",
               "employees": a.get("fullTimeEmployees"), "website": a.get("website") or "",
               "country": a.get("country") or "", "description_en": (a.get("longBusinessSummary") or "").strip(),
               "source": "Yahoo Finance"}
        return {k: v for k, v in out.items() if v not in ("", None)}
    except Exception as e:
        print(f"  perfil Yahoo {ticker} falló: {e}", file=sys.stderr); return {}

def sec_profile(cik):
    """Respaldo SEC: descripción SIC, bolsa y sede, sin inventar actividad."""
    try:
        j = json.loads(get(f"https://data.sec.gov/submissions/CIK{cik}.json"))
        addr = (j.get("addresses") or {}).get("business") or {}
        out = {"industry": j.get("sicDescription") or "", "exchange": (j.get("exchanges") or [""])[0],
               "country": addr.get("stateOrCountryDescription") or "", "website": j.get("website") or "",
               "description_en": (j.get("description") or "").strip(), "source": "SEC EDGAR"}
        return {k: v for k, v in out.items() if v not in ("", None)}
    except Exception as e:
        print(f"  perfil SEC {cik} falló: {e}", file=sys.stderr); return {}


def price_series(ticker):
    sym = ticker.replace("-", ".") if ticker in ("BRK-B","BF-B") else ticker
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range=25y&interval=1wk"
    try:
        j = json.loads(get(url, sec=False))
        res = j["chart"]["result"][0]
        ts, closes = res["timestamp"], res["indicators"]["quote"][0]["close"]
        out = []
        for t, c in zip(ts, closes):
            if c: out.append([datetime.utcfromtimestamp(t).strftime("%Y-%m-%d"), round(c, 2)])
        return out
    except Exception as e:
        print(f"  precio {ticker} falló: {e}", file=sys.stderr); return []

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--tickers", default=""); a = ap.parse_args()
    tickers = [t.strip().upper() for t in a.tickers.split(",") if t.strip()] or sp500_tickers()
    for extra in ("ACN", "FDS"):
        if extra not in tickers: tickers.append(extra)
    if a.limit: tickers = tickers[:a.limit]
    mapping = {r["ticker"]: r for r in json.loads(get("https://www.sec.gov/files/company_tickers.json")).values()}
    DATA.mkdir(exist_ok=True); (DATA / "companies").mkdir(exist_ok=True)
    index, ok = [], 0
    for i, t in enumerate(tickers):
        info = mapping.get(t) or mapping.get(t.replace("-", "."))
        if not info: print(f"[{i+1}/{len(tickers)}] {t}: sin CIK, salto"); continue
        cik = str(info["cik_str"]).zfill(10)
        try:
            facts = json.loads(get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"))["facts"]
        except Exception as e:
            print(f"[{i+1}/{len(tickers)}] {t}: SEC falló {e}"); continue
        series = {k: series_from_facts(facts, cs, kind) for k, (kind, cs) in CONCEPTS.items()}
        # Marcas de resultados: ingresos/EPS del trimestre y fecha filed SEC.
        _, rev_q = series_from_facts(facts, CONCEPTS["rev"][1], "ltm", return_quarters=True)
        _, eps_q = series_from_facts(facts, CONCEPTS["eps"][1], "ltm", return_quarters=True)
        earnings = []
        for period in sorted(set(rev_q) | set(eps_q)):
            if period < "2005-01-01": continue
            filed = max([d[period]["filed"] for d in (rev_q, eps_q) if period in d and d[period].get("filed")], default="")
            if not filed: continue
            earnings.append({"date": filed, "period": period,
                             "rev_q": rev_q.get(period, {}).get("val"),
                             "eps_q": eps_q.get(period, {}).get("val")})
        dates = sorted(set().union(*[set(s) for s in series.values()])) if series else []
        dates = [d for d in dates if d >= "2005-01-01"]
        cols = {k: [ (round(s[d], 4) if d in s else None) for d in dates] for k, s in series.items()}
        # derivados
        def col(k): return cols.get(k, [None]*len(dates))
        debt, cashst, fcf, wc, netwc, ebitda = [], [], [], [], [], []
        for j in range(len(dates)):
            dn = sum(v for v in (col("debt_nc")[j], col("debt_c")[j], col("lease_nc")[j], col("lease_c")[j]) if v is not None)
            debt.append(dn or None)
            cs = sum(v for v in (col("cash")[j], col("stinv")[j]) if v is not None)
            cashst.append(cs or None)
            fcf.append(col("cfo")[j] - col("capex")[j] if col("cfo")[j] is not None and col("capex")[j] is not None else None)
            wc.append(col("ca")[j] - col("cl")[j] if col("ca")[j] is not None and col("cl")[j] is not None else None)
            netwc.append((col("ca")[j] - (col("cash")[j] or 0)) - (col("cl")[j] - (col("debt_c")[j] or 0))
                         if col("ca")[j] is not None and col("cl")[j] is not None else None)
            ebitda.append(col("ebit")[j] + col("da")[j] if col("ebit")[j] is not None and col("da")[j] is not None else None)
        cols.update(debt=debt, cashst=cashst, fcf=fcf, wc=wc, netwc=netwc, ebitda=ebitda)
        profile = yahoo_profile(t) or sec_profile(cik)
        if not profile:  # reutiliza el perfil anterior si hoy fallan las fuentes
            try:
                profile = json.loads((DATA / "companies" / f"{t}.json").read_text()).get("profile") or {}
            except Exception:
                profile = {}
        payload = {"ticker": t, "name": info["title"], "profile": profile, "dates": dates, "series": cols,
                   "earnings": earnings,
                   "price": price_series(t), "updated": date.today().isoformat()}
        (DATA / "companies" / f"{t}.json").write_text(json.dumps(payload, separators=(",", ":")))
        index.append({"ticker": t, "name": info["title"]}); ok += 1
        print(f"[{i+1}/{len(tickers)}] {t} ok ({len(dates)} trimestres, {len(payload['price'])} precios)")
    (DATA / "index.json").write_text(json.dumps(
        {"updated": date.today().isoformat(), "companies": sorted(index, key=lambda x: x["ticker"])},
        separators=(",", ":")))
    print(f"Total: {ok} empresas")

if __name__ == "__main__":
    main()
