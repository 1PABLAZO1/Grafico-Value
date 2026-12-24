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

EXTRA_US = ['ARM', 'GFS', 'MDB', 'PDD', 'RBLX', 'SPOT', 'SHOP', 'TEAM', 'TTD', 'ZS', 'SNOW', 'NET', 'HUBS', 'MELI',
  # Grandes cotizadas en EE. UU. fuera del S&P 500 (verificadas con datos SEC + precio)
  'COIN', 'HOOD', 'RDDT', 'DKNG', 'RIVN', 'SOFI', 'AFRM', 'MSTR', 'DDOG', 'WDAY', 'TOST', 'DUOL']
  # Nota: ADR/extranjeras en EE. UU. (BABA, TSM, NVO…) se probaron el 23 dic 2026 y
  # SEC no trae sus fundamentales en us-gaap (solo balance o nada): fuera, sin inventar.

FALLBACK = """AAPL MSFT NVDA AMZN GOOGL META BRK-B AVGO TSLA JPM LLY V MA UNH XOM COST HD PG JNJ ABBV NFLX CRM ORCL WMT BAC KO PEP MRK CVX ACN CSCO MCD ABT AMD LIN TMUS IBM GE CAT TXN QCOM AMGN HON UNP LOW INTU AMAT BKNG ISRG GS MS BLK SCHW ADP MDT SYK GILD REGN LRCX PANW KLAC SNPS CDNS MAR CTAS ADSK PAYX ORLY ROST FAST EA DD NKE DIS BA MMM INTC F GM T VZ PFE C WFC AXP SBUX UBER ABNB PYPL SQ SHOP MELI FDS SPGI MCO ICE CME NDAQ TGT DG DLTR YUM CMG LULU MAR HLT DAL UAL LUV FDX UPS DE MMM EMR ETN ITW GD LMT RTX NOC BA HON MMM""".split()

CONCEPTS = {  # clave: (tipo, [conceptos us-gaap/ifrs-full en orden de preferencia])
 # Banca/seguros: ingresos netos (RevenuesNetOfInterestExpense) en vez de
 # ingresos brutos; utilities reguladas con su concepto propio. Extranjeras
 # 20-F: conceptos IFRS y moneda de cuentas distinta del USD.
 "rev": ("ltm", ["RevenueFromContractWithCustomerExcludingAssessedTax","RevenuesNetOfInterestExpense",
                 "RegulatedAndUnregulatedOperatingRevenue","Revenues","SalesRevenueNet",
                 "RevenueFromContractWithCustomerIncludingAssessedTax","Revenue"]),
 "ebit": ("ltm", ["OperatingIncomeLoss","ProfitLossFromOperatingActivities"]),
 "net": ("ltm", ["NetIncomeLoss","NetIncomeLossAvailableToCommonStockholdersBasic","ProfitLoss"]),
 "cfo": ("ltm", ["NetCashProvidedByUsedInOperatingActivities","NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
                 "CashFlowsFromUsedInOperatingActivities"]),
 "capex": ("ltm", ["PaymentsToAcquirePropertyPlantAndEquipment","PaymentsToAcquireProductiveAssets",
                   "PaymentsToAcquireOtherPropertyPlantAndEquipment",
                   "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"]),
 "acq": ("ltm", ["PaymentsToAcquireBusinessesNetOfCashAcquired","PaymentsToAcquireBusinessesGross"]),
 "repurchase": ("ltm", ["PaymentsForRepurchaseOfCommonStock","PaymentsForRepurchaseOfEquity"]),
 "divs": ("ltm", ["PaymentsOfDividendsCommonStock","PaymentsOfDividends",
                  "DividendsPaidClassifiedAsFinancingActivities"]),
 "sbc": ("ltm", ["ShareBasedCompensation","AllocatedShareBasedCompensationExpense",
                 "ExpenseFromSharebasedPaymentTransactionsInWhichGoodsOrServicesReceivedDidNotQualifyForRecognitionAsAssets"]),
 "interest": ("ltm", ["InterestExpense","InterestExpenseDebt","InterestAndDebtExpense","InterestExpenseNonoperating"]),
 "da": ("ltm", ["DepreciationDepletionAndAmortization","DepreciationAmortizationAndAccretionNet",
                "DepreciationAmortizationAndOther","DepreciationAndAmortization","Depreciation",
                "DepreciationAndAmortisationExpense"]),
 "eps": ("ltm", ["EarningsPerShareDiluted","EarningsPerShareBasic",
                 "DilutedEarningsLossPerShare","BasicEarningsLossPerShare"]),
 "dps": ("ltm", ["CommonStockDividendsPerShareCashPaid","CommonStockDividendsPerShareDeclared"]),
 "assets": ("inst", ["Assets"]), "liab": ("inst", ["Liabilities"]),
 "equity": ("inst", ["StockholdersEquity","StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
                     "EquityAttributableToOwnersOfParent","Equity"]),
 "cash": ("inst", ["CashAndCashEquivalentsAtCarryingValue",
                   "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents","CashAndCashEquivalents"]),
 "stinv": ("inst", ["ShortTermInvestments","AvailableForSaleSecuritiesCurrent"]),
 "ca": ("inst", ["AssetsCurrent","CurrentAssets"]), "cl": ("inst", ["LiabilitiesCurrent","CurrentLiabilities"]),
 "debt_nc": ("inst", ["LongTermDebtNoncurrent","DebtNoncurrent","NoncurrentBorrowings"]),
 "debt_total": ("inst", ["LongTermDebt","LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities",
                         "DebtLongtermAndShorttermCombinedAmount","Borrowings"]),
 "debt_c": ("inst", ["LongTermDebtCurrent","DebtCurrent",
                     "LongTermDebtAndCapitalLeaseObligationsCurrent","CurrentBorrowings"]),
 "lease_nc": ("inst", ["OperatingLeaseLiabilityNoncurrent","NoncurrentLeaseLiabilities"]),
 "lease_c": ("inst", ["OperatingLeaseLiabilityCurrent","CurrentLeaseLiabilities"]),
 "shares": ("inst", ["EntityCommonStockSharesOutstanding","CommonStockSharesOutstanding",
                     "WeightedAverageNumberOfDilutedSharesOutstanding",
                     "WeightedAverageNumberOfSharesOutstandingBasic"]),
}

def parse(d): return datetime.strptime(d, "%Y-%m-%d").date()

def _series_one(rows_all, kind):
    """Serie {fecha: valor} desde filas de un solo concepto/unidad."""
    if not rows_all: return {}, {}
    if kind=="inst":
        best={}
        for r in rows_all:
            if r.get("form") not in ("10-Q","10-K","20-F","40-F"): continue
            e=r["end"]
            if e not in best or r.get("filed","")>best[e].get("filed",""): best[e]=r
        return {e:r["val"] for e,r in best.items()}, {}
    # Flujo: los estados de caja vienen acumulados YTD; derivar trimestre restando
    # el acumulado anterior con el mismo inicio de ejercicio. P&L viene trimestral.
    # Extranjeras 20-F: solo anual; el punto anual ya es el LTM.
    by_start={}
    for r in rows_all:
        if "start" not in r or r.get("form") not in ("10-Q","10-K","20-F","40-F"): continue
        dur=(parse(r["end"])-parse(r["start"])).days
        if dur<55 or dur>400: continue
        by_start.setdefault(r["start"],{})[r["end"]]=max(by_start.get(r["start"],{}).get(r["end"],r),r,key=lambda x:x.get("filed",""))
    quarters={}; annual_out={}
    for start,ends in by_start.items():
        prev_end,prev_val=None,0
        for end in sorted(ends):
            r=ends[end]; dur=(parse(end)-parse(start)).days
            annual=dur>300
            if annual:
                # El anual ya es LTM; y el 4º trimestre sale restando el YTD
                # previo, para que el LTM trimestral siguiente no se rompa.
                annual_out[end]=r["val"]
                q=r["val"]-prev_val if prev_end and (parse(end)-parse(prev_end)).days<=125 else None
            elif dur<=125:
                q=r["val"]
            elif prev_end and (parse(end)-parse(prev_end)).days<=125:
                q=r["val"]-prev_val
            else:
                q=None
            if q is not None:
                if end not in quarters or r.get("filed","")>quarters[end][1]:
                    quarters[end]=(q,r.get("filed",""))
            prev_end,prev_val=end,r["val"]
    ends=sorted(quarters); out=dict(annual_out)
    for i in range(3,len(ends)):
        w=ends[i-3:i+1]
        if (parse(w[-1])-parse(w[0])).days<=400:
            out[w[-1]]=sum(quarters[x][0] for x in w)
    return out, {e:{"val":quarters[e][0],"filed":quarters[e][1]} for e in ends}

def series_from_facts(facts, concepts, kind, return_quarters=False):
    """Mejor concepto disponible: el preferido cuyo último dato no esté
    obsoleto frente al concepto más reciente (las empresas cambian de
    concepto: banca, REIT, extranjeras; mezclarlos corrompe la serie)."""
    cands=[]
    for concept in concepts:
        for tax in ("us-gaap","dei","ifrs-full"):
            node=facts.get(tax,{}).get(concept)
            if not node: continue
            units=node.get("units",{})
            # USD primero; si no, la moneda de cuentas que haya (CNY, EUR…).
            ordered=sorted(units, key=lambda u:(u not in ("USD","shares","USD/shares"), u))
            for u in ordered:
                out,quarters=_series_one(units[u], kind)
                if out: cands.append((out,quarters)); break
            break
    if not cands: return ({}, {}) if return_quarters else {}
    latest=max(max(out) for out,_ in cands)
    for out,quarters in cands:
        if (parse(latest)-parse(max(out))).days<=400 and len(out)>=2:
            return (out,quarters) if return_quarters else out
    out,quarters=max(cands,key=lambda c:(max(c[0]),len(c[0])))
    return (out,quarters) if return_quarters else out

def detect_fin_currency(facts):
    """Moneda de cuentas: la de los ingresos si no es USD (20-F)."""
    for concept in CONCEPTS["rev"][1]:
        for tax in ("us-gaap","ifrs-full"):
            node=facts.get(tax,{}).get(concept)
            if node and node.get("units"):
                if "USD" in node["units"]: return "USD"
                for u in node["units"]:
                    if len(u)==3 and u.isalpha(): return u
    return "USD"


_yahoo = {"opener": None, "crumb": None}
import threading as _threading
_yahoo_lock = _threading.Lock()
def yahoo_profile(ticker):
    """Perfil Yahoo (sector/industria/descripción); {} si falla, sin romper la descarga."""
    try:
        with _yahoo_lock:
            return _yahoo_profile_locked(ticker)
    except Exception as e:
        print(f"  perfil Yahoo {ticker} falló: {e}", file=sys.stderr); return {}

def _yahoo_profile_locked(ticker):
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
               f"?modules=assetProfile,defaultKeyStatistics,summaryDetail,calendarEvents&crumb={urllib.parse.quote(_yahoo['crumb'])}")
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with _yahoo["opener"].open(req, timeout=30) as r:
            j = json.loads(r.read())
        res = j["quoteSummary"]["result"][0]
        a = res.get("assetProfile") or {}
        def raw(mod, key):
            v = ((res.get(mod) or {}).get(key) or {}).get("raw")
            return v if isinstance(v, (int, float)) else None
        cal = ((res.get("calendarEvents") or {}).get("earnings") or {})
        edates = [d.get("fmt") for d in (cal.get("earningsDate") or []) if d.get("fmt")]
        out = {"next_earnings": ({"date": min(edates),
                                  "estimate": bool(cal.get("isEarningsDateEstimate"))}
                                 if edates else None),
               "sector": a.get("sector") or "", "industry": a.get("industry") or "",
               "employees": a.get("fullTimeEmployees"), "website": a.get("website") or "",
               "country": a.get("country") or "", "description_en": (a.get("longBusinessSummary") or "").strip(),
               "forward_eps": raw("defaultKeyStatistics", "forwardEps"),
            "shares_outstanding": raw("defaultKeyStatistics", "sharesOutstanding"),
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


def price_series_full(ticker):
    """Precio semanal Yahoo + moneda y nombre de la cotización."""
    sym = ticker  # Yahoo usa BRK-B / BF-B con guion
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=25y&interval=1wk"
    try:
        j = json.loads(get(url, sec=False))
        res = j["chart"]["result"][0]
        meta = res.get("meta") or {}
        ts, closes = res["timestamp"], res["indicators"]["quote"][0]["close"]
        out = []
        for t, c in zip(ts, closes):
            if c: out.append([datetime.utcfromtimestamp(t).strftime("%Y-%m-%d"), round(c, 4)])
        return out, meta.get("currency") or "", meta.get("longName") or meta.get("shortName") or ""
    except Exception as e:
        print(f"  precio {ticker} falló: {e}", file=sys.stderr); return [], "", ""

def price_series(ticker):
    return price_series_full(ticker)[0]

EU_COMPANIES = [  # (ticker, nombre, mercado, bolsa StockAnalysis, símbolo StockAnalysis)
    ('ACS.MC', 'ACS', 'IBEX 35', 'bme', 'ACS'),
    ('ACX.MC', 'Acerinox', 'IBEX 35', 'bme', 'ACX'),
    ('AENA.MC', 'Aena', 'IBEX 35', 'bme', 'AENA'),
    ('AMS.MC', 'Amadeus IT', 'IBEX 35', 'bme', 'AMS'),
    ('ANA.MC', 'Acciona', 'IBEX 35', 'bme', 'ANA'),
    ('ANE.MC', 'Acciona Energía', 'IBEX 35', 'bme', 'ANE'),
    ('BBVA.MC', 'BBVA', 'IBEX 35', 'bme', 'BBVA'),
    ('BKT.MC', 'Bankinter', 'IBEX 35', 'bme', 'BKT'),
    ('CABK.MC', 'CaixaBank', 'IBEX 35', 'bme', 'CABK'),
    ('CLNX.MC', 'Cellnex', 'IBEX 35', 'bme', 'CLNX'),
    ('COL.MC', 'Colonial', 'IBEX 35', 'bme', 'COL'),
    ('ELE.MC', 'Endesa', 'IBEX 35', 'bme', 'ELE'),
    ('ENG.MC', 'Enagás', 'IBEX 35', 'bme', 'ENG'),
    ('FCC.MC', 'FCC', 'IBEX 35', 'bme', 'FCC'),
    ('FER.MC', 'Ferrovial', 'IBEX 35', 'bme', 'FER'),
    ('GRF.MC', 'Grifols', 'IBEX 35', 'bme', 'GRF'),
    ('IAG.MC', 'IAG (Iberia/British Airways)', 'IBEX 35', 'lon', 'IAG'),
    ('IBE.MC', 'Iberdrola', 'IBEX 35', 'bme', 'IBE'),
    ('IDR.MC', 'Indra', 'IBEX 35', 'bme', 'IDR'),
    ('ITX.MC', 'Inditex', 'IBEX 35', 'bme', 'ITX'),
    ('LOG.MC', 'Logista', 'IBEX 35', 'bme', 'LOG'),
    ('MAP.MC', 'Mapfre', 'IBEX 35', 'bme', 'MAP'),
    ('MEL.MC', 'Meliá Hotels', 'IBEX 35', 'bme', 'MEL'),
    ('MRL.MC', 'Merlin Properties', 'IBEX 35', 'bme', 'MRL'),
    ('MTS.MC', 'ArcelorMittal', 'IBEX 35', 'ams', 'MT'),
    ('NTGY.MC', 'Naturgy', 'IBEX 35', 'bme', 'NTGY'),
    ('PUIG.MC', 'Puig Brands', 'IBEX 35', 'bme', 'PUIG'),
    ('RED.MC', 'Redeia', 'IBEX 35', 'bme', 'RED'),
    ('REP.MC', 'Repsol', 'IBEX 35', 'bme', 'REP'),
    ('ROVI.MC', 'Laboratorios Rovi', 'IBEX 35', 'bme', 'ROVI'),
    ('SAB.MC', 'Banco Sabadell', 'IBEX 35', 'bme', 'SAB'),
    ('SAN.MC', 'Banco Santander', 'IBEX 35', 'bme', 'SAN'),
    ('SCYR.MC', 'Sacyr', 'IBEX 35', 'bme', 'SCYR'),
    ('TEF.MC', 'Telefónica', 'IBEX 35', 'bme', 'TEF'),
    ('UNI.MC', 'Unicaja Banco', 'IBEX 35', 'bme', 'UNI'),
    ('ASML.AS', 'ASML', 'Ámsterdam', 'ams', 'ASML'),
    ('ADYEN.AS', 'Adyen', 'Ámsterdam', 'ams', 'ADYEN'),
    ('INGA.AS', 'ING Groep', 'Ámsterdam', 'ams', 'INGA'),
    ('PHIA.AS', 'Philips', 'Ámsterdam', 'ams', 'PHIA'),
    ('PRX.AS', 'Prosus', 'Ámsterdam', 'ams', 'PRX'),
    ('HEIA.AS', 'Heineken', 'Ámsterdam', 'ams', 'HEIA'),
    ('WKL.AS', 'Wolters Kluwer', 'Ámsterdam', 'ams', 'WKL'),
    ('AD.AS', 'Ahold Delhaize', 'Ámsterdam', 'ams', 'AD'),
    ('UMG.AS', 'Universal Music', 'Ámsterdam', 'ams', 'UMG'),
    ('ASM.AS', 'ASM International', 'Ámsterdam', 'ams', 'ASM'),
    ('MC.PA', 'LVMH', 'París', 'epa', 'MC'),
    ('OR.PA', "L'Oréal", 'París', 'epa', 'OR'),
    ('RMS.PA', 'Hermès', 'París', 'epa', 'RMS'),
    ('TTE.PA', 'TotalEnergies', 'París', 'epa', 'TTE'),
    ('SAN.PA', 'Sanofi', 'París', 'epa', 'SAN'),
    ('AI.PA', 'Air Liquide', 'París', 'epa', 'AI'),
    ('SU.PA', 'Schneider Electric', 'París', 'epa', 'SU'),
    ('BNP.PA', 'BNP Paribas', 'París', 'epa', 'BNP'),
    ('DG.PA', 'Vinci', 'París', 'epa', 'DG'),
    ('SAF.PA', 'Safran', 'París', 'epa', 'SAF'),
    ('AIR.PA', 'Airbus', 'París', 'epa', 'AIR'),
    ('EL.PA', 'EssilorLuxottica', 'París', 'epa', 'EL'),
    ('CAP.PA', 'Capgemini', 'París', 'epa', 'CAP'),
    ('DSY.PA', 'Dassault Systèmes', 'París', 'epa', 'DSY'),
    ('KER.PA', 'Kering', 'París', 'epa', 'KER'),
    ('SGO.PA', 'Saint-Gobain', 'París', 'epa', 'SGO'),
    ('ACA.PA', 'Crédit Agricole', 'París', 'epa', 'ACA'),
    ('ENGI.PA', 'Engie', 'París', 'epa', 'ENGI'),
    ('LR.PA', 'Legrand', 'París', 'epa', 'LR'),
    ('HO.PA', 'Thales', 'París', 'epa', 'HO'),
    ('SAP.DE', 'SAP', 'Fráncfort', 'etr', 'SAP'),
    ('SIE.DE', 'Siemens', 'Fráncfort', 'etr', 'SIE'),
    ('ALV.DE', 'Allianz', 'Fráncfort', 'etr', 'ALV'),
    ('DTE.DE', 'Deutsche Telekom', 'Fráncfort', 'etr', 'DTE'),
    ('MUV2.DE', 'Munich Re', 'Fráncfort', 'etr', 'MUV2'),
    ('BMW.DE', 'BMW', 'Fráncfort', 'etr', 'BMW'),
    ('MBG.DE', 'Mercedes-Benz', 'Fráncfort', 'etr', 'MBG'),
    ('VOW3.DE', 'Volkswagen', 'Fráncfort', 'etr', 'VOW3'),
    ('BAS.DE', 'BASF', 'Fráncfort', 'etr', 'BAS'),
    ('BAYN.DE', 'Bayer', 'Fráncfort', 'etr', 'BAYN'),
    ('DBK.DE', 'Deutsche Bank', 'Fráncfort', 'etr', 'DBK'),
    ('ADS.DE', 'Adidas', 'Fráncfort', 'etr', 'ADS'),
    ('RWE.DE', 'RWE', 'Fráncfort', 'etr', 'RWE'),
    ('IFX.DE', 'Infineon', 'Fráncfort', 'etr', 'IFX'),
    ('DB1.DE', 'Deutsche Börse', 'Fráncfort', 'etr', 'DB1'),
    ('DHL.DE', 'DHL Group', 'Fráncfort', 'etr', 'DHL'),
    ('SHL.DE', 'Siemens Healthineers', 'Fráncfort', 'etr', 'SHL'),
    ('ENR.DE', 'Siemens Energy', 'Fráncfort', 'etr', 'ENR'),
    ('RHM.DE', 'Rheinmetall', 'Fráncfort', 'etr', 'RHM'),
    ('ENEL.MI', 'Enel', 'Milán', 'bit', 'ENEL'),
    ('ENI.MI', 'Eni', 'Milán', 'bit', 'ENI'),
    ('ISP.MI', 'Intesa Sanpaolo', 'Milán', 'bit', 'ISP'),
    ('UCG.MI', 'UniCredit', 'Milán', 'bit', 'UCG'),
    ('G.MI', 'Generali', 'Milán', 'bit', 'G'),
    ('RACE.MI', 'Ferrari', 'Milán', 'bit', 'RACE'),
    ('PRY.MI', 'Prysmian', 'Milán', 'bit', 'PRY'),
    ('LDO.MI', 'Leonardo', 'Milán', 'bit', 'LDO'),
    ('MONC.MI', 'Moncler', 'Milán', 'bit', 'MONC'),
    ('REC.MI', 'Recordati', 'Milán', 'bit', 'REC'),
    ('NESN.SW', 'Nestlé', 'Zúrich', 'swx', 'NESN'),
    ('RO.SW', 'Roche', 'Zúrich', 'swx', 'ROG'),
    ('NOVN.SW', 'Novartis', 'Zúrich', 'swx', 'NOVN'),
    ('UBSG.SW', 'UBS', 'Zúrich', 'swx', 'UBSG'),
    ('ZURN.SW', 'Zurich Insurance', 'Zúrich', 'swx', 'ZURN'),
    ('ABBN.SW', 'ABB', 'Zúrich', 'swx', 'ABBN'),
    ('CFR.SW', 'Richemont', 'Zúrich', 'swx', 'CFR'),
    ('SREN.SW', 'Swiss Re', 'Zúrich', 'swx', 'SREN'),
    ('GIVN.SW', 'Givaudan', 'Zúrich', 'swx', 'GIVN'),
    ('LONN.SW', 'Lonza', 'Zúrich', 'swx', 'LONN'),
    ('SHEL.L', 'Shell', 'Londres', 'lon', 'SHEL'),
    ('AZN.L', 'AstraZeneca', 'Londres', 'lon', 'AZN'),
    ('HSBA.L', 'HSBC', 'Londres', 'lon', 'HSBA'),
    ('ULVR.L', 'Unilever', 'Londres', 'lon', 'ULVR'),
    ('BP.L', 'BP', 'Londres', 'lon', 'BP'),
    ('RIO.L', 'Rio Tinto', 'Londres', 'lon', 'RIO'),
    ('GSK.L', 'GSK', 'Londres', 'lon', 'GSK'),
    ('DGE.L', 'Diageo', 'Londres', 'lon', 'DGE'),
    ('BATS.L', 'British American Tobacco', 'Londres', 'lon', 'BATS'),
    ('REL.L', 'RELX', 'Londres', 'lon', 'REL'),
    ('LSEG.L', 'London Stock Exchange Group', 'Londres', 'lon', 'LSEG'),
    ('NG.L', 'National Grid', 'Londres', 'lon', 'NG'),
    ('BARC.L', 'Barclays', 'Londres', 'lon', 'BARC'),
    ('LLOY.L', 'Lloyds Banking Group', 'Londres', 'lon', 'LLOY'),
    ('RR.L', 'Rolls-Royce', 'Londres', 'lon', 'RR'),
    ('NOKIA.HE', 'Nokia', 'Helsinki', 'hel', 'NOKIA'),
    ('SAMPO.HE', 'Sampo', 'Helsinki', 'hel', 'SAMPO'),
    ('EQNR.OL', 'Equinor', 'Oslo', 'osl', 'EQNR'),
    ('DNB.OL', 'DNB Bank', 'Oslo', 'osl', 'DNB'),
    ('III.L', '3i', 'FTSE 100', 'lon', 'III'),
    ('ABDN.L', 'Aberdeen Group', 'FTSE 100', 'lon', 'ABDN'),
    ('ADM.L', 'Admiral Group', 'FTSE 100', 'lon', 'ADM'),
    ('AAF.L', 'Airtel Africa', 'FTSE 100', 'lon', 'AAF'),
    ('AAL.L', 'Anglo American plc', 'FTSE 100', 'lon', 'AAL'),
    ('ANTO.L', 'Antofagasta plc', 'FTSE 100', 'lon', 'ANTO'),
    ('ABF.L', 'Associated British Foods', 'FTSE 100', 'lon', 'ABF'),
    ('AUTO.L', 'Autotrader Group', 'FTSE 100', 'lon', 'AUTO'),
    ('AV.L', 'Aviva', 'FTSE 100', 'lon', 'AV'),
    ('BAB.L', 'Babcock International', 'FTSE 100', 'lon', 'BAB'),
    ('BA.L', 'BAE Systems', 'FTSE 100', 'lon', 'BA'),
    ('BBY.L', 'Balfour Beatty', 'FTSE 100', 'lon', 'BBY'),
    ('BTRW.L', 'Barratt Redrow', 'FTSE 100', 'lon', 'BTRW'),
    ('BLND.L', 'British Land', 'FTSE 100', 'lon', 'BLND'),
    ('BT-A.L', 'BT Group', 'FTSE 100', 'lon', 'BT.A'),
    ('BNZL.L', 'Bunzl', 'FTSE 100', 'lon', 'BNZL'),
    ('BRBY.L', 'Burberry Group', 'FTSE 100', 'lon', 'BRBY'),
    ('CNA.L', 'Centrica', 'FTSE 100', 'lon', 'CNA'),
    ('CCH.L', 'Coca-Cola HBC', 'FTSE 100', 'lon', 'CCH'),
    ('CPG.L', 'Compass Group', 'FTSE 100', 'lon', 'CPG'),
    ('CCC.L', 'Computacenter', 'FTSE 100', 'lon', 'CCC'),
    ('CTEC.L', 'Convatec', 'FTSE 100', 'lon', 'CTEC'),
    ('CRDA.L', 'Croda International', 'FTSE 100', 'lon', 'CRDA'),
    ('DCC.L', 'DCC Energy', 'FTSE 100', 'lon', 'DCC'),
    ('DPLM.L', 'Diploma', 'FTSE 100', 'lon', 'DPLM'),
    ('EZJ.L', 'EasyJet', 'FTSE 100', 'lon', 'EZJ'),
    ('EXPN.L', 'Experian', 'FTSE 100', 'lon', 'EXPN'),
    ('FRES.L', 'Fresnillo plc', 'FTSE 100', 'lon', 'FRES'),
    ('GAW.L', 'Games Workshop', 'FTSE 100', 'lon', 'GAW'),
    ('GLEN.L', 'Glencore', 'FTSE 100', 'lon', 'GLEN'),
    ('HLN.L', 'Haleon', 'FTSE 100', 'lon', 'HLN'),
    ('HLMA.L', 'Halma plc', 'FTSE 100', 'lon', 'HLMA'),
    ('HSX.L', 'Hiscox', 'FTSE 100', 'lon', 'HSX'),
    ('HWDN.L', 'Howdens Joinery', 'FTSE 100', 'lon', 'HWDN'),
    ('ICG.L', 'ICG', 'FTSE 100', 'lon', 'ICG'),
    ('IHG.L', 'IHG Hotels & Resorts', 'FTSE 100', 'lon', 'IHG'),
    ('IMI.L', 'IMI', 'FTSE 100', 'lon', 'IMI'),
    ('IMB.L', 'Imperial Brands', 'FTSE 100', 'lon', 'IMB'),
    ('INF.L', 'Informa', 'FTSE 100', 'lon', 'INF'),
    ('ITRK.L', 'Intertek', 'FTSE 100', 'lon', 'ITRK'),
    ('ITH.L', 'Ithaca Energy', 'FTSE 100', 'lon', 'ITH'),
    ('JD.L', 'JD Sports', 'FTSE 100', 'lon', 'JD'),
    ('BGEO.L', 'Lion Finance Group', 'FTSE 100', 'lon', 'BGEO'),
    ('KGF.L', 'Kingfisher plc', 'FTSE 100', 'lon', 'KGF'),
    ('LAND.L', 'Land Securities', 'FTSE 100', 'lon', 'LAND'),
    ('LGEN.L', 'Legal & General', 'FTSE 100', 'lon', 'LGEN'),
    ('LMP.L', 'LondonMetric Property', 'FTSE 100', 'lon', 'LMP'),
    ('MNG.L', 'M&G', 'FTSE 100', 'lon', 'MNG'),
    ('MKS.L', 'Marks & Spencer', 'FTSE 100', 'lon', 'MKS'),
    ('MRO.L', 'Melrose Industries', 'FTSE 100', 'lon', 'MRO'),
    ('NWG.L', 'NatWest Group', 'FTSE 100', 'lon', 'NWG'),
    ('NXT.L', 'Next plc', 'FTSE 100', 'lon', 'NXT'),
    ('PSON.L', 'Pearson plc', 'FTSE 100', 'lon', 'PSON'),
    ('PSH.L', 'Pershing Square Holdings', 'FTSE 100', 'lon', 'PSH'),
    ('PRU.L', 'Prudential plc', 'FTSE 100', 'lon', 'PRU'),
    ('RKT.L', 'Reckitt', 'FTSE 100', 'lon', 'RKT'),
    ('RTO.L', 'Rentokil Initial', 'FTSE 100', 'lon', 'RTO'),
    ('SGE.L', 'Sage Group', 'FTSE 100', 'lon', 'SGE'),
    ('SBRY.L', "Sainsbury's", 'FTSE 100', 'lon', 'SBRY'),
    ('SGRO.L', 'Segro', 'FTSE 100', 'lon', 'SGRO'),
    ('SVT.L', 'Severn Trent', 'FTSE 100', 'lon', 'SVT'),
    ('SMIN.L', 'Smiths Group', 'FTSE 100', 'lon', 'SMIN'),
    ('SN.L', 'Smith & Nephew', 'FTSE 100', 'lon', 'SN'),
    ('SPX.L', 'Spirax Group', 'FTSE 100', 'lon', 'SPX'),
    ('SSE.L', 'SSE plc', 'FTSE 100', 'lon', 'SSE'),
    ('STAN.L', 'Standard Chartered', 'FTSE 100', 'lon', 'STAN'),
    ('SDLF.L', 'Standard Life', 'FTSE 100', 'lon', 'SDLF'),
    ('STJ.L', "St. James's Place", 'FTSE 100', 'lon', 'STJ'),
    ('TSCO.L', 'Tesco', 'FTSE 100', 'lon', 'TSCO'),
    ('BBOX.L', 'Tritax Big Box REIT', 'FTSE 100', 'lon', 'BBOX'),
    ('UU.L', 'United Utilities', 'FTSE 100', 'lon', 'UU'),
    ('VOD.L', 'Vodafone Group', 'FTSE 100', 'lon', 'VOD'),
    ('WEIR.L', 'Weir', 'FTSE 100', 'lon', 'WEIR'),
    ('WTB.L', 'Whitbread', 'FTSE 100', 'lon', 'WTB'),
    ('WPP.L', 'WPP', 'FTSE 100', 'lon', 'WPP'),
    ('AC.PA', 'Accor', 'CAC 40', 'epa', 'AC'),
    ('CS.PA', 'Axa', 'CAC 40', 'epa', 'CS'),
    ('EN.PA', 'Bouygues', 'CAC 40', 'epa', 'EN'),
    ('BVI.PA', 'Bureau Veritas', 'CAC 40', 'epa', 'BVI'),
    ('CA.PA', 'Carrefour', 'CAC 40', 'epa', 'CA'),
    ('BN.PA', 'Danone', 'CAC 40', 'epa', 'BN'),
    ('FGR.PA', 'Eiffage', 'CAC 40', 'epa', 'FGR'),
    ('ERF.PA', 'Eurofins Scientific', 'CAC 40', 'epa', 'ERF'),
    ('ENX.PA', 'Euronext', 'CAC 40', 'epa', 'ENX'),
    ('ML.PA', 'Michelin', 'CAC 40', 'epa', 'ML'),
    ('ORA.PA', 'Orange', 'CAC 40', 'epa', 'ORA'),
    ('RI.PA', 'Pernod Ricard', 'CAC 40', 'epa', 'RI'),
    ('PUB.PA', 'Publicis', 'CAC 40', 'epa', 'PUB'),
    ('RNO.PA', 'Renault', 'CAC 40', 'epa', 'RNO'),
    ('GLE.PA', 'Société Générale', 'CAC 40', 'epa', 'GLE'),
    ('STMPA.PA', 'STMicroelectronics', 'CAC 40', 'epa', 'STMPA'),
    ('URW.PA', 'Unibail-Rodamco-Westfield', 'CAC 40', 'epa', 'URW'),
    ('VIE.PA', 'Veolia', 'CAC 40', 'epa', 'VIE'),
    ('BEI.DE', 'Beiersdorf', 'DAX 40', 'etr', 'BEI'),
    ('BNR.DE', 'Brenntag', 'DAX 40', 'etr', 'BNR'),
    ('CBK.DE', 'Commerzbank', 'DAX 40', 'etr', 'CBK'),
    ('CON.DE', 'Continental', 'DAX 40', 'etr', 'CON'),
    ('DTG.DE', 'Daimler Truck', 'DAX 40', 'etr', 'DTG'),
    ('EOAN.DE', 'E.ON', 'DAX 40', 'etr', 'EOAN'),
    ('FRE.DE', 'Fresenius', 'DAX 40', 'etr', 'FRE'),
    ('FME.DE', 'Fresenius Medical Care', 'DAX 40', 'etr', 'FME'),
    ('G1A.DE', 'GEA Group', 'DAX 40', 'etr', 'G1A'),
    ('HNR1.DE', 'Hannover Re', 'DAX 40', 'etr', 'HNR1'),
    ('HEI.DE', 'Heidelberg Materials', 'DAX 40', 'etr', 'HEI'),
    ('HEN3.DE', 'Henkel', 'DAX 40', 'etr', 'HEN3'),
    ('MRK.DE', 'Merck', 'DAX 40', 'etr', 'MRK'),
    ('MTX.DE', 'MTU Aero Engines', 'DAX 40', 'etr', 'MTX'),
    ('PAH3.DE', 'Porsche SE', 'DAX 40', 'etr', 'PAH3'),
    ('G24.DE', 'Scout24', 'DAX 40', 'etr', 'G24'),
    ('SY1.DE', 'Symrise', 'DAX 40', 'etr', 'SY1'),
    ('VNA.DE', 'Vonovia', 'DAX 40', 'etr', 'VNA'),
    ('ZAL.DE', 'Zalando', 'DAX 40', 'etr', 'ZAL'),
    ('KNEBV.HE', 'KONE', 'Helsinki', 'hel', 'KNEBV'),
    ('FORTUM.HE', 'Fortum', 'Helsinki', 'hel', 'FORTUM'),
    ('TEL.OL', 'Telenor', 'Oslo', 'osl', 'TEL'),
    ('MOWI.OL', 'Mowi', 'Oslo', 'osl', 'MOWI'),
    # Ampliación 23 dic 2026: más Europa (verificada empresa a empresa al generarla)
    ('VIS.MC', 'Viscofan', 'Madrid', 'bme', 'VIS'),
    ('ALM.MC', 'Almirall', 'Madrid', 'bme', 'ALM'),
    ('CIE.MC', 'CIE Automotive', 'Madrid', 'bme', 'CIE'),
    ('VID.MC', 'Vidrala', 'Madrid', 'bme', 'VID'),
    ('PHM.MC', 'PharmaMar', 'Madrid', 'bme', 'PHM'),
    ('TRE.MC', 'Técnicas Reunidas', 'Madrid', 'bme', 'TRE'),
    ('CAF.MC', 'CAF', 'Madrid', 'bme', 'CAF'),
    ('A3M.MC', 'Atresmedia', 'Madrid', 'bme', 'A3M'),
    ('FAE.MC', 'Faes Farma', 'Madrid', 'bme', 'FAE'),
    ('DOM.MC', 'Global Dominion', 'Madrid', 'bme', 'DOM'),
    ('BESI.AS', 'BE Semiconductor', 'Ámsterdam', 'ams', 'BESI'),
    ('RAND.AS', 'Randstad', 'Ámsterdam', 'ams', 'RAND'),
    ('AKZA.AS', 'AkzoNobel', 'Ámsterdam', 'ams', 'AKZA'),
    ('NN.AS', 'NN Group', 'Ámsterdam', 'ams', 'NN'),
    ('ABN.AS', 'ABN AMRO', 'Ámsterdam', 'ams', 'ABN'),
    ('KPN.AS', 'KPN', 'Ámsterdam', 'ams', 'KPN'),
    ('DSFIR.AS', 'DSM-Firmenich', 'Ámsterdam', 'ams', 'DSFIR'),
    ('VPK.AS', 'Vopak', 'Ámsterdam', 'ams', 'VPK'),
    ('LIGHT.AS', 'Signify', 'Ámsterdam', 'ams', 'LIGHT'),
    ('SBMO.AS', 'SBM Offshore', 'Ámsterdam', 'ams', 'SBMO'),
    ('STLAM.MI', 'Stellantis', 'Milán', 'bit', 'STLAM'),
    ('MB.MI', 'Mediobanca', 'Milán', 'bit', 'MB'),
    ('BMPS.MI', 'Monte dei Paschi', 'Milán', 'bit', 'BMPS'),
    ('BAMI.MI', 'Banco BPM', 'Milán', 'bit', 'BAMI'),
    ('FBK.MI', 'FinecoBank', 'Milán', 'bit', 'FBK'),
    ('PST.MI', 'Poste Italiane', 'Milán', 'bit', 'PST'),
    ('TRN.MI', 'Terna', 'Milán', 'bit', 'TRN'),
    ('SRG.MI', 'Snam', 'Milán', 'bit', 'SRG'),
    ('A2A.MI', 'A2A', 'Milán', 'bit', 'A2A'),
    ('DIA.MI', 'Diasorin', 'Milán', 'bit', 'DIA'),
    ('CPR.MI', 'Campari', 'Milán', 'bit', 'CPR'),
    ('AMP.MI', 'Amplifon', 'Milán', 'bit', 'AMP'),
    ('PIRC.MI', 'Pirelli', 'Milán', 'bit', 'PIRC'),
    ('AZM.MI', 'Azimut', 'Milán', 'bit', 'AZM'),
    ('HOLN.SW', 'Holcim', 'Zúrich', 'swx', 'HOLN'),
    ('SIKA.SW', 'Sika', 'Zúrich', 'swx', 'SIKA'),
    ('LOGN.SW', 'Logitech', 'Zúrich', 'swx', 'LOGN'),
    ('SCMN.SW', 'Swisscom', 'Zúrich', 'swx', 'SCMN'),
    ('SLHN.SW', 'Swiss Life', 'Zúrich', 'swx', 'SLHN'),
    ('BAER.SW', 'Julius Baer', 'Zúrich', 'swx', 'BAER'),
    ('PGHN.SW', 'Partners Group', 'Zúrich', 'swx', 'PGHN'),
    ('SOON.SW', 'Sonova', 'Zúrich', 'swx', 'SOON'),
    ('ALC.SW', 'Alcon', 'Zúrich', 'swx', 'ALC'),
    ('KNIN.SW', 'Kuehne+Nagel', 'Zúrich', 'swx', 'KNIN'),
    ('NOKIA.HE', 'Nokia', 'Helsinki', 'hel', 'NOKIA'),
    ('NESTE.HE', 'Neste', 'Helsinki', 'hel', 'NESTE'),
    ('SAMPO.HE', 'Sampo', 'Helsinki', 'hel', 'SAMPO'),
    ('UPM.HE', 'UPM', 'Helsinki', 'hel', 'UPM'),
    ('STERV.HE', 'Stora Enso', 'Helsinki', 'hel', 'STERV'),
    ('METSO.HE', 'Metso', 'Helsinki', 'hel', 'METSO'),
    ('ELISA.HE', 'Elisa', 'Helsinki', 'hel', 'ELISA'),
    ('EQNR.OL', 'Equinor', 'Oslo', 'osl', 'EQNR'),
    ('DNB.OL', 'DNB Bank', 'Oslo', 'osl', 'DNB'),
    ('AKRBP.OL', 'Aker BP', 'Oslo', 'osl', 'AKRBP'),
    ('YAR.OL', 'Yara', 'Oslo', 'osl', 'YAR'),
    ('NHY.OL', 'Norsk Hydro', 'Oslo', 'osl', 'NHY'),
    ('ORK.OL', 'Orkla', 'Oslo', 'osl', 'ORK'),
    ('GJF.OL', 'Gjensidige', 'Oslo', 'osl', 'GJF'),
    ('TOM.OL', 'Tomra', 'Oslo', 'osl', 'TOM'),
    ('VOLV-B.ST', 'Volvo', 'Estocolmo', 'sto', 'VOLV.B'),
    ('ERIC-B.ST', 'Ericsson', 'Estocolmo', 'sto', 'ERIC.B'),
    ('ATCO-A.ST', 'Atlas Copco', 'Estocolmo', 'sto', 'ATCO.A'),
    ('SEB-A.ST', 'SEB', 'Estocolmo', 'sto', 'SEB.A'),
    ('SWED-A.ST', 'Swedbank', 'Estocolmo', 'sto', 'SWED.A'),
    ('SHB-A.ST', 'Handelsbanken', 'Estocolmo', 'sto', 'SHB.A'),
    ('HM-B.ST', 'H&M', 'Estocolmo', 'sto', 'HM.B'),
    ('SAND.ST', 'Sandvik', 'Estocolmo', 'sto', 'SAND'),
    ('ALFA.ST', 'Alfa Laval', 'Estocolmo', 'sto', 'ALFA'),
    ('EPI-A.ST', 'Epiroc', 'Estocolmo', 'sto', 'EPI.A'),
    ('HEXA-B.ST', 'Hexagon', 'Estocolmo', 'sto', 'HEXA.B'),
    ('EVO.ST', 'Evolution', 'Estocolmo', 'sto', 'EVO'),
    ('ASSA-B.ST', 'Assa Abloy', 'Estocolmo', 'sto', 'ASSA.B'),
    ('SKF-B.ST', 'SKF', 'Estocolmo', 'sto', 'SKF.B'),
    ('BOL.ST', 'Boliden', 'Estocolmo', 'sto', 'BOL'),
    ('SCA-B.ST', 'SCA', 'Estocolmo', 'sto', 'SCA.B'),
    ('ESSITY-B.ST', 'Essity', 'Estocolmo', 'sto', 'ESSITY.B'),
    ('TEL2-B.ST', 'Tele2', 'Estocolmo', 'sto', 'TEL2.B'),
    ('NOVO-B.CO', 'Novo Nordisk', 'Copenhague', 'cph', 'NOVO.B'),
    ('MAERSK-B.CO', 'Maersk', 'Copenhague', 'cph', 'MAERSK.B'),
    ('DSV.CO', 'DSV', 'Copenhague', 'cph', 'DSV'),
    ('VWS.CO', 'Vestas', 'Copenhague', 'cph', 'VWS'),
    ('ORSTED.CO', 'Ørsted', 'Copenhague', 'cph', 'ORSTED'),
    ('COLO-B.CO', 'Coloplast', 'Copenhague', 'cph', 'COLO.B'),
    ('GMAB.CO', 'Genmab', 'Copenhague', 'cph', 'GMAB'),
    ('PNDORA.CO', 'Pandora', 'Copenhague', 'cph', 'PNDORA'),
    ('CARL-B.CO', 'Carlsberg', 'Copenhague', 'cph', 'CARL.B'),
    ('DANSKE.CO', 'Danske Bank', 'Copenhague', 'cph', 'DANSKE'),
    ('TRYG.CO', 'Tryg', 'Copenhague', 'cph', 'TRYG'),
    ('DEMANT.CO', 'Demant', 'Copenhague', 'cph', 'DEMANT'),
    ('ISS.CO', 'ISS', 'Copenhague', 'cph', 'ISS'),
    ('ABI.BR', 'AB InBev', 'Bruselas', 'ebr', 'ABI'),
    ('KBC.BR', 'KBC', 'Bruselas', 'ebr', 'KBC'),
    ('UCB.BR', 'UCB', 'Bruselas', 'ebr', 'UCB'),
    ('SOLB.BR', 'Solvay', 'Bruselas', 'ebr', 'SOLB'),
    ('AGS.BR', 'Ageas', 'Bruselas', 'ebr', 'AGS'),
    ('PROX.BR', 'Proximus', 'Bruselas', 'ebr', 'PROX'),
    ('UMI.BR', 'Umicore', 'Bruselas', 'ebr', 'UMI'),
    ('ACKB.BR', 'Ackermans & van Haaren', 'Bruselas', 'ebr', 'ACKB'),
    ('GBLB.BR', 'GBL', 'Bruselas', 'ebr', 'GBLB'),
    ('COLR.BR', 'Colruyt', 'Bruselas', 'ebr', 'COLR'),
    ('EDP.LS', 'EDP', 'Lisboa', 'eli', 'EDP'),
    ('GALP.LS', 'Galp', 'Lisboa', 'eli', 'GALP'),
    ('JMT.LS', 'Jerónimo Martins', 'Lisboa', 'eli', 'JMT'),
    ('BCP.LS', 'Millennium bcp', 'Lisboa', 'eli', 'BCP'),
    ('NOS.LS', 'NOS', 'Lisboa', 'eli', 'NOS'),
    ('SON.LS', 'Sonae', 'Lisboa', 'eli', 'SON'),
    ('EBS.VI', 'Erste Group', 'Viena', 'vie', 'EBS'),
    ('RBI.VI', 'Raiffeisen Bank', 'Viena', 'vie', 'RBI'),
    ('OMV.VI', 'OMV', 'Viena', 'vie', 'OMV'),
    ('VOE.VI', 'voestalpine', 'Viena', 'vie', 'VOE'),
    ('ANDR.VI', 'Andritz', 'Viena', 'vie', 'ANDR'),
    ('WIE.VI', 'Wienerberger', 'Viena', 'vie', 'WIE'),
    ('VER.VI', 'Verbund', 'Viena', 'vie', 'VER'),
    ('POST.VI', 'Österreichische Post', 'Viena', 'vie', 'POST'),
    ('GTT.PA', 'GTT', 'París', 'epa', 'GTT'),
    ('VK.PA', 'Vallourec', 'París', 'epa', 'VK'),
    ('P911.DE', 'Porsche AG', 'Fráncfort', 'etr', 'P911'),
    ('ENR.DE', 'Siemens Energy', 'Fráncfort', 'etr', 'ENR'),
    ('RHM.DE', 'Rheinmetall', 'Fráncfort', 'etr', 'RHM'),
    ('SHL.DE', 'Siemens Healthineers', 'Fráncfort', 'etr', 'SHL'),
    ('DHL.DE', 'DHL Group', 'Fráncfort', 'etr', 'DHL'),
    ('AIXA.DE', 'Aixtron', 'Fráncfort', 'etr', 'AIXA'),
    ('IMB.L', 'Imperial Brands', 'Londres', 'lon', 'IMB'),
    ('VOD.L', 'Vodafone', 'Londres', 'lon', 'VOD'),
    ('NWG.L', 'NatWest', 'Londres', 'lon', 'NWG'),
    ('STAN.L', 'Standard Chartered', 'Londres', 'lon', 'STAN'),
    ('PRU.L', 'Prudential', 'Londres', 'lon', 'PRU'),
    ('AV.L', 'Aviva', 'Londres', 'lon', 'AV'),
    ('LGEN.L', 'Legal & General', 'Londres', 'lon', 'LGEN'),
    ('ANTO.L', 'Antofagasta', 'Londres', 'lon', 'ANTO'),
    ('GLEN.L', 'Glencore', 'Londres', 'lon', 'GLEN'),
    ('FRES.L', 'Fresnillo', 'Londres', 'lon', 'FRES'),
    ('SBRY.L', "Sainsbury's", 'Londres', 'lon', 'SBRY'),
    ('TSCO.L', 'Tesco', 'Londres', 'lon', 'TSCO'),
    ('MKS.L', 'Marks & Spencer', 'Londres', 'lon', 'MKS'),
    ('NXT.L', 'Next', 'Londres', 'lon', 'NXT'),
    ('IHG.L', 'IHG Hotels', 'Londres', 'lon', 'IHG'),
    ('CPG.L', 'Compass Group', 'Londres', 'lon', 'CPG'),
    ('EXPN.L', 'Experian', 'Londres', 'lon', 'EXPN'),
    ('HLMA.L', 'Halma', 'Londres', 'lon', 'HLMA'),
    ('DCC.L', 'DCC', 'Londres', 'lon', 'DCC'),
    ('WEIR.L', 'Weir Group', 'Londres', 'lon', 'WEIR'),
    ('BA.L', 'BAE Systems', 'Londres', 'lon', 'BA'),
]


# ---------- Europa: IBEX 35 + grandes europeas ----------
# Fundamentales de StockAnalysis (datos de S&P Global): 20 trimestres o
# 10 semestres según la empresa, cash flow solo anual en parte de ellas.
# Precio histórico de Yahoo Finance. Lo que no consta va vacío y se dice
# en las notas de cobertura; nunca se estima. Lista verificada empresa a
# empresa el 22 dic 2026 en el piloto privado.
import html as _html
from concurrent.futures import ThreadPoolExecutor

SA_UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
         "Accept": "text/html"}
SA_MONTHS = {m: i + 1 for i, m in enumerate(
    ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"])}
SA_SUFFIXES = [" Revenue Growth", " Gross Profit Growth", " Operating Income Growth",
               " Net Income Growth", " EPS Growth", " Cash & Investments Growth",
               " Total Debt Growth", " Net Cash Growth", " Net Cash Per Share Growth",
               " Operating Cash Flow Growth", " CapEx Growth", " Free Cash Flow Growth",
               " Dividend Per Share Growth"]

def _sa_date(cell):
    m = re.search(r"([A-Z][a-z]{2}) (\d{1,2}), (\d{4})", cell)
    if not m or m.group(1) not in SA_MONTHS: return ""
    return f"{m.group(3)}-{SA_MONTHS[m.group(1)]:02d}-{int(m.group(2)):02d}"

def _sa_number(cell):
    clean = cell.replace(",", "").rstrip("%").strip()
    if not clean or clean in ("-", "—"): return None
    neg = clean.startswith("(") and clean.endswith(")")
    try: v = float(clean.strip("()"))
    except ValueError: return None
    return -v if neg else v

def fetch_sa(exchange, symbol, path, quarterly):
    """Tabla de fundamentales StockAnalysis; None si no responde/no hay tabla."""
    url = (f"https://stockanalysis.com/quote/{exchange}/{urllib.parse.quote(symbol)}/{path}"
           + ("?period=quarterly" if quarterly else ""))
    for attempt in range(2):
        try:
            req = urllib.request.Request(url, headers=SA_UA)
            with urllib.request.urlopen(req, timeout=45) as r:
                page = r.read().decode("utf-8", "ignore")
            break
        except Exception as e:
            if attempt: print(f"  StockAnalysis {symbol} {path} falló: {e}", file=sys.stderr); return None
            time.sleep(2)
    m = re.search(r"Financials in (millions|billions|thousands) ([A-Z]{3})", page)
    scale = {"billions": 1e9, "thousands": 1e3}.get(m.group(1) if m else "", 1e6)
    rows, periods, current = {}, [], None
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", page, re.S):
        cells = [re.sub(r"\s+", " ", _html.unescape(re.sub(r"<[^>]+>", " ", c))).strip()
                 for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", tr, re.S)]
        if not cells or len(cells) < 2 or not cells[0]: continue
        label = cells[0]
        for suffix in SA_SUFFIXES:
            if len(label) > len(suffix) and label.endswith(suffix):
                label = label[:-len(suffix)]; break
        if label == "Period Ending":
            current = [_sa_date(c) for c in cells[1:]]
            if len([d for d in current if d]) > len(periods):
                periods = [d for d in current if d]
            continue
        if current is None or label in rows: continue
        rows[label] = (current, [_sa_number(c) for c in cells[1:1 + len(current)]])
    if not periods or not rows: return None
    return {"scale": scale, "currency": m.group(2) if m else None,
            "periods": periods, "rows": rows}

def sa_discrete(stmt, labels, factor):
    """[(fecha, valor|None)] cronológico de la etiqueta con más datos."""
    if not stmt: return []
    best, best_n = None, 0
    for label in labels:
        row = stmt["rows"].get(label)
        if not row: continue
        n = sum(1 for v in row[1] if v is not None)
        if n > best_n: best, best_n = row, n
    if not best: return []
    by_date = {}
    for d, v in zip(best[0], best[1]):
        if d: by_date[d] = None if v is None else v * factor
    return sorted(by_date.items())

def _ltm(pts, ppy, absolute=False):
    if ppy <= 1:
        return [[d, abs(v) if absolute else v] for d, v in pts if v is not None]
    out, expected = [], (ppy - 1) * 365 / ppy
    for i in range(ppy - 1, len(pts)):
        w = pts[i - ppy + 1:i + 1]
        if any(v is None for _, v in w): continue
        span = (parse(w[-1][0]) - parse(w[0][0])).days
        if abs(span - expected) > 75: continue
        s = sum(v for _, v in w)
        out.append([w[-1][0], abs(s) if absolute else s])
    return out

def sa_flow(q, a, labels, ppy, absolute=False, unscaled=False, zero=False, annual_first=False):
    """LTM trimestral/semestral + ejercicios anuales antiguos delante."""
    discrete = [(d, 0 if (zero and v is None) else v)
                for d, v in sa_discrete(q, labels, 1 if unscaled else (q or {}).get("scale", 1e6))]
    ltm = _ltm(discrete, ppy, absolute)
    annual = [[d, abs(v) if absolute else v] for d, v in
              sa_discrete(a, labels, 1 if unscaled else (a or {}).get("scale", 1e6)) if v is not None]
    if annual_first and len(annual) >= 4: return annual
    if not ltm: return annual
    first = (parse(ltm[0][0]) - timedelta(days=60)).isoformat()
    return [p for p in annual if p[0] < first] + ltm

def sa_instant(q, a, labels):
    by_date = {}
    for stmt in (a, q):
        for d, v in sa_discrete(stmt, labels, (stmt or {}).get("scale", 1e6)):
            if v is not None: by_date[d] = v
    return [[d, by_date[d]] for d in sorted(by_date)]

def periods_per_year(stmt):
    if not stmt or len(stmt["periods"]) < 3: return 1
    dates = sorted(set(stmt["periods"]))
    gaps = sorted((parse(dates[i]) - parse(dates[i - 1])).days for i in range(1, len(dates)))
    median = gaps[len(gaps) // 2] if gaps else 365
    return 4 if median <= 120 else 2 if median <= 240 else 1

def combine_pts(series_list, fn):
    """Combina series [[fecha, valor]] alineando por fecha exacta o último valor."""
    dates = sorted({d for s in series_list for d, _ in s})
    out = []
    for d in dates:
        vals = []
        for s in series_list:
            v = None
            for dd, vv in s:
                if dd <= d: v = vv
                else: break
            vals.append(v)
        r = fn(vals)
        if r is not None: out.append([d, r])
    return out

def fx_series(from_cur, to_cur):
    pts, _, _ = price_series_full(f"{from_cur}{to_cur}=X")
    if pts: return pts
    pts, _, _ = price_series_full(f"{to_cur}{from_cur}=X")
    return [[d, 1 / v] for d, v in pts if v > 0]

def build_european(eu):
    ticker, name, market, exchange, symbol = eu
    inc_q = fetch_sa(exchange, symbol, "financials/", True)
    inc_a = fetch_sa(exchange, symbol, "financials/", False)
    bal_q = fetch_sa(exchange, symbol, "financials/balance-sheet/", True)
    bal_a = fetch_sa(exchange, symbol, "financials/balance-sheet/", False)
    cf_q = fetch_sa(exchange, symbol, "financials/cash-flow-statement/", True)
    cf_a = fetch_sa(exchange, symbol, "financials/cash-flow-statement/", False)
    if not inc_q and not inc_a:
        raise RuntimeError(f"StockAnalysis sin fundamentales para {ticker}")
    fin_cur = (inc_q or inc_a).get("currency") or "EUR"
    ppy = periods_per_year(inc_q)
    cf_ppy = periods_per_year(cf_q) if cf_q and len(cf_q["periods"]) >= 4 else 1

    rev = sa_flow(inc_q, inc_a, ["Revenue", "Total Revenue", "Operating Revenue"], ppy)
    ebit = sa_flow(inc_q, inc_a, ["Operating Income", "EBIT"], ppy)
    net = sa_flow(inc_q, inc_a, ["Net Income"], ppy)
    interest = sa_flow(inc_q, inc_a, ["Interest Expense"], ppy, absolute=True)
    ebitda_row = sa_flow(inc_q, inc_a, ["EBITDA"], ppy)
    eps = sa_flow(inc_q, inc_a, ["EPS (Diluted)", "EPS (Basic)", "Earnings Per Share"], ppy, unscaled=True)
    dps = sa_flow(inc_q, inc_a, ["Dividend Per Share"], ppy, unscaled=True, zero=True)
    cfo = sa_flow(cf_q, cf_a, ["Operating Cash Flow"], cf_ppy)
    capex = sa_flow(cf_q, cf_a, ["Capital Expenditures"], cf_ppy, absolute=True)
    acq = sa_flow(cf_q, cf_a, ["Cash Acquisitions"], cf_ppy, absolute=True, zero=True)
    repurchase = sa_flow(cf_q, cf_a, ["Repurchase of Common Stock"], cf_ppy, absolute=True, zero=True)
    divs = sa_flow(cf_q, cf_a, ["Total Dividends Paid", "Dividends Paid", "Common Dividends Paid"],
                   cf_ppy, absolute=True, zero=True, annual_first=True)
    sbc = sa_flow(cf_q, cf_a, ["Stock-Based Compensation"], cf_ppy)
    da = sa_flow(cf_q, cf_a, ["Depreciation & Amortization"], cf_ppy, absolute=True)
    fcf = combine_pts([cfo, capex], lambda v: v[0] - v[1] if None not in v else None)
    if not fcf: fcf = sa_flow(cf_q, cf_a, ["Free Cash Flow"], cf_ppy)
    ebitda = ebitda_row or combine_pts([ebit, da], lambda v: v[0] + (v[1] or 0) if v[0] is not None else None)

    assets = sa_instant(bal_q, bal_a, ["Total Assets"])
    liab = sa_instant(bal_q, bal_a, ["Total Liabilities"])
    equity = sa_instant(bal_q, bal_a, ["Shareholders' Equity", "Total Common Equity"])
    debt = sa_instant(bal_q, bal_a, ["Total Debt"])
    net_cash = sa_instant(bal_q, bal_a, ["Net Cash (Debt)"])
    cash_direct = sa_instant(bal_q, bal_a, ["Cash & Short-Term Investments", "Cash & Investments"])
    cash = sa_instant(bal_q, bal_a, ["Cash & Equivalents"])
    stinv = sa_instant(bal_q, bal_a, ["Short-Term Investments"])
    net_debt = [[d, -v] for d, v in net_cash] or combine_pts(
        [debt, cash_direct], lambda v: v[0] - (v[1] or 0) if v[0] is not None else None)
    cashst = cash_direct or combine_pts(
        [debt, net_debt], lambda v: v[0] - v[1] if None not in v else None) or combine_pts(
        [cash, stinv], lambda v: v[0] + (v[1] or 0) if v[0] is not None else None)
    ca = sa_instant(bal_q, bal_a, ["Total Current Assets"])
    cl = sa_instant(bal_q, bal_a, ["Total Current Liabilities"])
    wc = combine_pts([ca, cl], lambda v: v[0] - v[1] if None not in v else None)
    debt_c = sa_instant(bal_q, bal_a, ["Current Portion of Long-Term Debt"])
    lease_c = sa_instant(bal_q, bal_a, ["Current Portion of Leases"])
    debt_nc = sa_instant(bal_q, bal_a, ["Long-Term Debt"])
    lease_nc = sa_instant(bal_q, bal_a, ["Long-Term Leases"])
    corto = combine_pts([debt_c, lease_c],
                        lambda v: (v[0] or 0) + (v[1] or 0) if any(x is not None for x in v) else None)
    netwc = combine_pts([wc, cashst, corto],
                        lambda v: v[0] - (v[1] or 0) + (v[2] or 0) if v[0] is not None else None)
    shares = sa_instant(bal_q, bal_a, ["Total Common Shares Outstanding", "Filing Date Shares Outstanding"])
    if len(shares) < 4:
        diluted = [[d, v] for d, v in sa_discrete(
            inc_q, ["Shares Outstanding (Diluted)", "Diluted Shares Outstanding",
                    "Shares Outstanding (Basic)", "Basic Shares Outstanding"],
            (inc_q or {}).get("scale", 1e6)) if v is not None]
        if len(diluted) > len(shares): shares = diluted
    if not dps:
        dps = combine_pts([divs, shares], lambda v: v[0] / v[1] if v[0] is not None and v[1] else None)

    price, currency, yname = price_series_full(ticker)
    currency = currency or fin_cur
    pence = currency == "GBp"
    if pence:
        price = [[d, round(v / 100, 4)] for d, v in price]
        currency = "GBP"
    price_fin, fx_used = price, False
    if currency != fin_cur and price:
        fx = fx_series(currency, fin_cur)
        converted = []
        for d, v in price:
            rate = None
            for fd, fv in fx:
                if fd <= d: rate = fv
                else: break
            if rate: converted.append([d, round(v * rate, 4)])
        price_fin, fx_used = (converted, True) if converted else ([], False)

    profile = yahoo_profile(ticker)
    next_earnings = profile.pop("next_earnings", None)
    forward_pe = None
    feps = profile.pop("forward_eps", None)
    if feps and feps > 0 and price_fin:
        cand = price_fin[-1][1] / feps
        if 0 < cand <= 150: forward_pe = round(cand, 2)
    if not profile:
        try:
            profile = json.loads((DATA / "companies" / f"{ticker}.json").read_text()).get("profile") or {}
        except Exception:
            profile = {}
    if not next_earnings:
        try:
            next_earnings = json.loads(
                (DATA / "companies" / f"{ticker}.json").read_text()).get("next_earnings")
        except Exception:
            next_earnings = None

    # Marcas de resultados en fin de periodo (sin fecha de presentación).
    rev_q = dict(sa_discrete(inc_q, ["Revenue", "Total Revenue", "Operating Revenue"],
                             (inc_q or {}).get("scale", 1e6)))
    eps_q = dict(sa_discrete(inc_q, ["EPS (Diluted)", "EPS (Basic)"], 1))
    earnings = [{"date": d, "period": d, "rev_q": rev_q.get(d), "eps_q": eps_q.get(d),
                 "kind": "Fin de periodo (sin fecha de presentación)"}
                for d in sorted(set(rev_q) | set(eps_q)) if rev_q.get(d) is not None or eps_q.get(d) is not None]

    named = {"rev": rev, "ebit": ebit, "net": net, "cfo": cfo, "capex": capex, "acq": acq,
             "repurchase": repurchase, "divs": divs, "sbc": sbc, "interest": interest,
             "da": da, "eps": eps, "dps": dps, "assets": assets, "liab": liab,
             "equity": equity, "cash": cash, "stinv": stinv, "ca": ca, "cl": cl,
             "debt_nc": debt_nc, "debt_c": debt_c, "lease_nc": lease_nc, "lease_c": lease_c,
             "shares": shares, "debt": debt, "cashst": cashst, "fcf": fcf, "wc": wc,
             "netwc": netwc, "ebitda": ebitda}
    dates = sorted({d for s in named.values() for d, _ in s if d >= "2005-01-01"})
    cols = {}
    for k, s in named.items():
        by_date = dict(s)
        cols[k] = [round(by_date[d], 4) if d in by_date else None for d in dates]

    freq = (f"trimestrales ({len(inc_q['periods'])} trimestres; LTM = suma de los 4 últimos)" if ppy == 4
            else f"semestrales ({len(inc_q['periods'])} semestres; LTM = suma de los 2 últimos)" if ppy == 2
            else "anuales")
    notes = [f"Europa ({market}): fundamentales {freq} de StockAnalysis en {fin_cur}; "
             f"precio histórico de Yahoo Finance en {currency}. El histórico fundamental "
             "europeo es más corto que el de EE. UU. (SEC): en rangos largos solo se dibuja el precio."]
    if cf_ppy == 1 and cfo:
        notes.append("El cash flow de esta empresa solo consta anual en la fuente "
                     "(un punto por ejercicio); el resto sigue su ritmo trimestral/semestral.")
    if pence:
        notes.append("Cotiza en peniques en Londres; el precio se muestra convertido a libras (£).")
    if currency != fin_cur:
        notes.append(f"Cotiza en {currency} y presenta cuentas en {fin_cur}: el PER y la valoración "
                     "convierten el precio con el tipo de cambio histórico de Yahoo Finance."
                     if fx_used else
                     f"Cotiza en {currency} y presenta cuentas en {fin_cur}, pero no se pudo obtener "
                     "el tipo de cambio histórico: PER y valoración van sin datos.")
    missing = [label for key, label in [("ebit", "EBIT y margen EBIT"), ("sbc", "compensación en acciones"),
                                        ("cfo", "flujo de caja operativo"), ("fcf", "FCF"),
                                        ("wc", "capital circulante"), ("dps", "dividendo por acción")]
               if not named[key]]
    notes.append("Sin dato en la fuente europea para esta empresa: vencimientos de la deuda por años, "
                 "segmentos" + (", " + ", ".join(missing) if missing else "") +
                 ". Esos paneles/series van como «sin datos»; no se estiman.")
    if not ebit:
        notes.append("Sin EBIT comparable en la fuente (típico en banca y seguros): el P&L "
                     "muestra ingresos y beneficio neto, y el margen es el neto.")
    notes.append("Las marcas de resultados van en el fin del periodo: la fuente europea no trae "
                 "la fecha de presentación.")
    if forward_pe:
        notes.append(f"PER forward de consenso de analistas (Yahoo Finance, hoy): "
                     f"{str(forward_pe).replace('.', ',')}x. Es una estimación de analistas, "
                     "no el PER trailing del gráfico.")

    payload = {"ticker": ticker, "name": name, "market": market, "region": "eu",
               "currency": currency, "fin_currency": fin_cur,
               "periods_per_year": ppy, "cf_annual_only": bool(cf_ppy == 1 and cfo),
               "profile": profile, "dates": dates, "series": cols,
               "earnings": earnings, "price": price, "price_fin": price_fin,
               "forward_pe": forward_pe, "next_earnings": next_earnings, "notes": notes,
               "updated": date.today().isoformat()}
    stats = {"ppy": ppy, "cf_annual": bool(cf_ppy == 1 and cfo), "ebit": bool(ebit),
             "sbc": bool(sbc), "periods": len(inc_q["periods"]) if inc_q else 0}
    return payload, stats

def european_index_entry(eu, payload=None):
    ticker, name, market = eu[0], eu[1], eu[2]
    entry = {"ticker": ticker, "name": name, "market": market, "region": "eu"}
    if payload: entry["currency"] = payload.get("currency") or ""
    return entry

def generate_europe(only=None):
    """Genera las europeas (o las de `only`) y devuelve (entradas índice, stats).
    Si una empresa falla y ya tenía JSON, se conserva el anterior."""
    todo = [eu for eu in EU_COMPANIES if only is None or eu[0] in only]
    (DATA / "companies").mkdir(parents=True, exist_ok=True)
    entries, all_stats, payloads = {}, {}, {}
    def work(eu):
        try:
            payload, stats = build_european(eu)
            (DATA / "companies" / f"{eu[0]}.json").write_text(
                json.dumps(payload, separators=(",", ":")))
            return eu, european_index_entry(eu, payload), stats, "", payload
        except Exception as e:
            old = DATA / "companies" / f"{eu[0]}.json"
            if old.exists():
                try:
                    payload = json.loads(old.read_text())
                    return eu, european_index_entry(eu, payload), None, f"conservado anterior ({e})", payload
                except Exception:
                    pass
            return eu, None, None, str(e), None
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i, (eu, entry, stats, err, payload) in enumerate(pool.map(work, todo)):
            if entry: entries[eu[0]] = entry
            if stats: all_stats[eu[0]] = stats
            if payload: payloads[eu[0]] = payload
            print(f"[EU {i + 1}/{len(todo)}] {eu[0]} {'ok' if stats else err}")
    return entries, all_stats, payloads


def _last_val(arr):
    for v in reversed(arr or []):
        if v is not None: return v
    return None

def write_sector_medians(payloads):
    """Medianas por sector (PER, margen EBIT/neto, ROIC/ROE) desde las empresas del
    índice generadas en esta pasada; data/sectors.json para la comparación
    sectorial de la web. Solo con muestra suficiente; nada estimado."""
    import statistics
    by = {}
    for c in payloads:
        sector = (c.get("profile") or {}).get("sector")
        if not sector: continue
        s = c.get("series") or {}
        rev, ebit, debt, equity, eps, net = (_last_val(s.get(k)) for k in
                                        ("rev", "ebit", "debt", "equity", "eps", "net"))
        price_fin = c.get("price_fin") or c.get("price") or []
        price = price_fin[-1][1] if price_fin else None
        per = price / eps if price and eps and eps > 0 and price / eps <= 150 else None
        margin = 100 * ebit / rev if rev and ebit is not None else None
        roic = (100 * ebit / ((debt or 0) + (equity or 0))
                if ebit is not None and ((debt or 0) + (equity or 0)) else None)
        # Equivalentes para banca/seguros sin EBIT: margen neto y ROE.
        net_margin = 100 * net / rev if rev and net is not None else None
        roe = 100 * net / equity if net is not None and equity and equity > 0 else None
        d = by.setdefault(sector, {"per": [], "ebit_margin": [], "roic": [],
                                   "net_margin": [], "roe": [], "n": 0})
        d["n"] += 1
        for k, v in (("per", per), ("ebit_margin", margin), ("roic", roic),
                     ("net_margin", net_margin), ("roe", roe)):
            if v is not None: d[k].append(v)
    sectors = {}
    for sector, d in by.items():
        if d["n"] < 5: continue
        sectors[sector] = {"n": d["n"],
            **{k: (round(statistics.median(d[k]), 2) if len(d[k]) >= 5 else None)
               for k in ("per", "ebit_margin", "roic", "net_margin", "roe")}}
    if sectors:
        (DATA / "sectors.json").write_text(json.dumps(
            {"updated": date.today().isoformat(), "sectors": sectors},
            separators=(",", ":")))
        print(f"Medianas sectoriales: {len(sectors)} sectores")
    return sectors

def merge_index(new_entries, replace_tickers=None):
    """Fusiona entradas en data/index.json sin perder las demás empresas."""
    path = DATA / "index.json"
    try:
        current = json.loads(path.read_text()).get("companies", [])
    except Exception:
        current = []
    replace = set(replace_tickers or new_entries)
    kept = [c for c in current if c["ticker"] not in replace]
    companies = sorted(kept + list(new_entries.values()), key=lambda x: x["ticker"])
    path.write_text(json.dumps({"updated": date.today().isoformat(), "companies": companies},
                               separators=(",", ":")))
    return companies


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--tickers", default="")
    ap.add_argument("--europe-only", action="store_true")
    ap.add_argument("--us-only", action="store_true"); a = ap.parse_args()
    eu_tickers = {eu[0] for eu in EU_COMPANIES}
    requested = [t.strip().upper() for t in a.tickers.split(",") if t.strip()]
    eu_only = [t for t in requested if t in eu_tickers] or None
    if a.europe_only or (requested and eu_only and len(eu_only) == len(requested)):
        entries, _, _payloads = generate_europe(set(eu_only) if eu_only else None)
        companies = merge_index(entries, replace_tickers=set(eu_only) if eu_only else eu_tickers)
        print(f"Total índice: {len(companies)} empresas ({len(entries)} europeas generadas)")
        return
    tickers = [t for t in requested if t not in eu_tickers] or sp500_tickers()
    for extra in EXTRA_US:
        if extra not in tickers and not requested: tickers.append(extra)
    for extra in ("ACN", "FDS"):
        if extra not in tickers: tickers.append(extra)
    if a.limit: tickers = tickers[:a.limit]
    mapping = {r["ticker"]: r for r in json.loads(get("https://www.sec.gov/files/company_tickers.json")).values()}
    DATA.mkdir(exist_ok=True); (DATA / "companies").mkdir(exist_ok=True)
    index, ok, us_payloads = [], 0, []
    for i, t in enumerate(tickers):
        info = mapping.get(t) or mapping.get(t.replace("-", "."))
        if not info: print(f"[{i+1}/{len(tickers)}] {t}: sin CIK, salto"); continue
        cik = str(info["cik_str"]).zfill(10)
        try:
            facts = json.loads(get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"))["facts"]
        except Exception as e:
            print(f"[{i+1}/{len(tickers)}] {t}: SEC falló {e}"); continue
        series = {k: series_from_facts(facts, cs, kind) for k, (kind, cs) in CONCEPTS.items()}
        def _lv(d): return d[max(d)] if d else None
        if _lv(series.get("rev") or {}) is not None and _lv(series.get("net") or {}) is not None \
           and _lv(series["rev"]) < _lv(series["net"]):
            # Ingresos parciales (p. ej. solo contratos en un REIT): buscar el total.
            for concept in CONCEPTS["rev"][1]:
                alt = series_from_facts(facts, [concept], "ltm")
                if _lv(alt) is not None and _lv(alt) >= _lv(series["net"]):
                    series["rev"] = alt; break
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
            parts = [v for v in (col("debt_nc")[j], col("debt_c")[j]) if v is not None]
            leases = sum(v for v in (col("lease_nc")[j], col("lease_c")[j]) if v is not None)
            if parts:
                dn = sum(parts) + leases
            elif col("debt_total")[j] is not None:
                dn = col("debt_total")[j] + leases
            else:
                dn = leases
            debt.append(dn or None)
            cs = sum(v for v in (col("cash")[j], col("stinv")[j]) if v is not None)
            cashst.append(cs or None)
            fcf.append(col("cfo")[j] - col("capex")[j] if col("cfo")[j] is not None and col("capex")[j] is not None else None)
            wc.append(col("ca")[j] - col("cl")[j] if col("ca")[j] is not None and col("cl")[j] is not None else None)
            netwc.append((col("ca")[j] - (col("cash")[j] or 0)) - (col("cl")[j] - (col("debt_c")[j] or 0))
                         if col("ca")[j] is not None and col("cl")[j] is not None else None)
            ebitda.append(col("ebit")[j] + col("da")[j] if col("ebit")[j] is not None and col("da")[j] is not None else None)
        cols.update(debt=debt, cashst=cashst, fcf=fcf, wc=wc, netwc=netwc, ebitda=ebitda)
        # Pasivos por identidad contable si el concepto no consta.
        if not any(v is not None for v in cols.get("liab", [])):
            cols["liab"] = [col("assets")[j] - col("equity")[j]
                            if col("assets")[j] is not None and col("equity")[j] is not None
                            else None for j in range(len(dates))]
        # Reorganizaciones (nuevo CIK) y cambios de concepto: si la serie
        # nueva viene vacía u obsoleta y la anterior tenía datos, se conserva
        # la anterior en vez de vaciar la empresa.
        try:
            prev = json.loads((DATA / "companies" / f"{t}.json").read_text())
        except Exception:
            prev = None
        if prev and prev.get("dates"):
            pdates, pseries = prev["dates"], prev.get("series") or {}
            def _last_date(ds, vs):
                ds2 = [d for d, v in zip(ds, vs or []) if v is not None]
                return ds2[-1] if ds2 else None
            for k in list(cols):
                new_last = _last_date(dates, cols[k])
                old_last = _last_date(pdates, pseries.get(k))
                if old_last and (not new_last or
                                 (parse(old_last) - parse(new_last)).days > 0):
                    by_date = dict(zip(dates, cols[k]))
                    for d, v in zip(pdates, pseries.get(k) or []):
                        if v is not None and by_date.get(d) is None:
                            by_date[d] = v
                    dates = sorted(by_date)
                    for k2 in cols:
                        m = dict(zip(dates, cols[k2])) if k2 != k else by_date
                        cols[k2] = [m.get(d) for d in dates]
        profile = yahoo_profile(t) or sec_profile(cik)
        if not profile:  # reutiliza el perfil anterior si hoy fallan las fuentes
            try:
                profile = json.loads((DATA / "companies" / f"{t}.json").read_text()).get("profile") or {}
            except Exception:
                profile = {}
        profile.pop("forward_eps", None)
        next_earnings = profile.pop("next_earnings", None)
        if not next_earnings:
            try:
                next_earnings = json.loads(
                    (DATA / "companies" / f"{t}.json").read_text()).get("next_earnings")
            except Exception:
                next_earnings = None
        fin_cur = detect_fin_currency(facts)
        price = price_series(t)
        price_fin, notes = price, []
        if fin_cur != "USD" and price:
            fx = fx_series("USD", fin_cur)
            converted = []
            for d, v in price:
                rate = None
                for fd, fv in fx:
                    if fd <= d: rate = fv
                    else: break
                if rate: converted.append([d, round(v * rate, 4)])
            if converted:
                price_fin = converted
                notes.append(f"Cotiza en USD y presenta cuentas en {fin_cur}: el PER y la "
                             "valoración convierten el precio con el tipo de cambio "
                             "histórico de Yahoo Finance.")
            else:
                price_fin = []
                notes.append(f"Cotiza en USD y presenta cuentas en {fin_cur}, pero no se "
                             "pudo obtener el tipo de cambio histórico: PER y valoración "
                             "van sin datos.")
        if not any(v is not None for v in cols.get("rev", [])) or \
           not any(v is not None for v in cols.get("net", [])):
            notes.append("Fundamentales incompletos en SEC EDGAR para esta empresa "
                         "(reorganización societaria o presentación extranjera): se "
                         "muestra lo que consta, sin estimar lo que falta.")
        payload = {"ticker": t, "name": info["title"], "market": "EE. UU.", "region": "us",
                   "currency": "USD", "fin_currency": fin_cur, "periods_per_year": 4,
                   "profile": profile, "dates": dates, "series": cols,
                   "earnings": earnings, "next_earnings": next_earnings, "notes": notes,
                   "price": price, "price_fin": price_fin,
                   "updated": date.today().isoformat()}
        (DATA / "companies" / f"{t}.json").write_text(json.dumps(payload, separators=(",", ":")))
        index.append({"ticker": t, "name": info["title"], "market": "EE. UU.", "region": "us",
                      "currency": "USD"}); ok += 1; us_payloads.append(payload)
        print(f"[{i+1}/{len(tickers)}] {t} ok ({len(dates)} trimestres, {len(payload['price'])} precios)")
    entries = {c["ticker"]: c for c in index}
    eu_payloads = {}
    if not a.us_only:
        eu_entries, _, eu_payloads = generate_europe(set(eu_only) if eu_only else None)
        entries.update(eu_entries)
    if not requested and not a.limit and not a.us_only:
        write_sector_medians(us_payloads + list(eu_payloads.values()))
    if requested or a.limit:
        # Generación parcial: fusionar sin perder el resto del índice.
        companies = merge_index(entries)
    else:
        companies = sorted(entries.values(), key=lambda x: x["ticker"])
        (DATA / "index.json").write_text(json.dumps(
            {"updated": date.today().isoformat(), "companies": companies},
            separators=(",", ":")))
    print(f"Total: {ok} EE. UU.; índice con {len(companies)} empresas")

if __name__ == "__main__":
    main()
