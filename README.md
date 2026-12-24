# Gráficos de empresas

Web pública de gráficos fundamentales estilo Koyfin, en español y modo oscuro.
Datos reales y gratuitos: fundamentales de SEC EDGAR para EE. UU. y de
StockAnalysis para Europa (series LTM), precio semanal de Yahoo Finance.
Un workflow de GitHub Actions (`.github/workflows/update-data.yml`) descarga
los datos cada día a las 06:37 UTC y los publica en `data/`; GitHub Pages
sirve la web estática.

Cobertura: 877 empresas — S&P 500 y grandes cotizadas en EE. UU. (SEC
EDGAR) y 353 europeas (IBEX 35 completo, FTSE 100, CAC 40, DAX 40 y
grandes de Ámsterdam, Milán, Zúrich, Estocolmo, Copenhague, Bruselas,
Lisboa, Viena, Helsinki, Oslo y Madrid, vía StockAnalysis). La web incluye
resumen en una frase, semáforo de calidad explicado, comparación con la
mediana del sector (`data/sectors.json`, regenerada en la actualización
diaria), precio objetivo orientativo, alertas locales de favoritos,
informe PDF imprimible y modo presentación compartible. En Europa el histórico fundamental es más corto
(trimestral o semestral según la empresa, cash flow solo anual en parte de
ellas) y los huecos van marcados «sin datos», nunca estimados. El PER es
trailing, no NTM; el forward es aproximación sin consenso salvo donde se
indica consenso de analistas.
