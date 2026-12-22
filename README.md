# Gráficos de empresas

Web pública de gráficos fundamentales estilo Koyfin, en español y modo oscuro.
Datos reales y gratuitos: fundamentales de SEC EDGAR para EE. UU. y de
StockAnalysis para Europa (series LTM), precio semanal de Yahoo Finance.
Un workflow de GitHub Actions (`.github/workflows/update-data.yml`) descarga
los datos cada día a las 06:37 UTC y los publica en `data/`; GitHub Pages
sirve la web estática.

Cobertura: empresas del S&P 500 (más ACN y FDS) y 123 europeas (IBEX 35
completo y grandes de París, Fráncfort, Londres, Ámsterdam, Milán, Zúrich,
Helsinki y Oslo). En Europa el histórico fundamental es más corto
(trimestral o semestral según la empresa, cash flow solo anual en parte de
ellas) y los huecos van marcados «sin datos», nunca estimados. El PER es
trailing, no NTM; el forward es aproximación sin consenso salvo donde se
indica consenso de analistas.
