# Gráficos de empresas

Web pública de gráficos fundamentales estilo Koyfin, en español y modo oscuro.
Datos reales y gratuitos: fundamentales de SEC EDGAR (series LTM) y precio
semanal de Yahoo Finance. Un workflow de GitHub Actions
(`.github/workflows/update-data.yml`) descarga los datos cada día a las
06:37 UTC y los publica en `data/`; GitHub Pages sirve la web estática.

Cobertura: empresas del S&P 500 (más ACN y FDS). El PER es trailing, no NTM.
